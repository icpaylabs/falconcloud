import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const execFileAsync = promisify(execFile);
const DEFAULT_GITHUB_REPO = process.env.FALCONCLOUD_GITHUB_REPO || "icpaylabs/falconcloud";
const DEFAULT_BRANCH = process.env.FALCONCLOUD_GITHUB_BRANCH || "main";
const CDN_BASE =
  process.env.FALCONCLOUD_CDN_URL || "https://falconcloud-releases.icpay-app.workers.dev";

function findRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(process.cwd(), "..", ".."),
  ];
  for (const p of candidates) {
    if (fs.existsSync(path.join(p, "package.json")) && fs.existsSync(path.join(p, ".git"))) {
      return p;
    }
  }
  return process.cwd();
}

function readCurrentVersion(): string {
  const root = findRepoRoot();
  const candidates = [
    path.join(root, "package.json"),
    path.resolve(process.cwd(), "package.json"),
  ];
  for (const p of candidates) {
    try {
      if (!fs.existsSync(p)) continue;
      const pkg = JSON.parse(fs.readFileSync(p, "utf8")) as { version?: string };
      if (pkg.version) return pkg.version.replace(/^v/i, "");
    } catch {
      // try next
    }
  }
  return "1.0.0";
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export async function GET() {
  const currentVersion = readCurrentVersion();
  const repo = DEFAULT_GITHUB_REPO;
  const branch = DEFAULT_BRANCH;

  let latestVersion = currentVersion;
  let tagName = `v${currentVersion}`;
  let releaseUrl = `https://github.com/${repo}/commits/${branch}`;
  let source: "github_main" | "github_release" | "github_tag" | "local" = "local";

  // 1. Check raw package.json on GitHub main branch (instant detection on push to main)
  try {
    const rawRes = await fetch(
      `https://raw.githubusercontent.com/${repo}/${branch}/package.json`,
      {
        headers: { "User-Agent": "FalconCloud-Updater/1.0" },
        cache: "no-store",
      }
    );
    if (rawRes.ok) {
      const pkg = (await rawRes.json()) as { version?: string };
      if (pkg.version) {
        latestVersion = pkg.version.replace(/^v/i, "");
        tagName = `v${latestVersion}`;
        source = "github_main";
      }
    }
  } catch {
    // fallback to releases/tags
  }

  // 2. Also check GitHub Releases / Tags in case a newer release tag exists
  try {
    const relRes = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "FalconCloud-Updater/1.0",
      },
      next: { revalidate: 120 },
    });
    if (relRes.ok) {
      const rel = (await relRes.json()) as { tag_name?: string; html_url?: string };
      if (rel.tag_name) {
        const relVer = rel.tag_name.replace(/^v/i, "");
        if (compareSemver(relVer, latestVersion) > 0) {
          latestVersion = relVer;
          tagName = rel.tag_name;
          source = "github_release";
        }
        if (rel.html_url) releaseUrl = rel.html_url;
      }
    } else {
      const tagRes = await fetch(`https://api.github.com/repos/${repo}/tags?per_page=1`, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "FalconCloud-Updater/1.0",
        },
        next: { revalidate: 120 },
      });
      if (tagRes.ok) {
        const tags = (await tagRes.json()) as Array<{ name?: string }>;
        if (tags[0]?.name) {
          const tagVer = tags[0].name.replace(/^v/i, "");
          if (compareSemver(tagVer, latestVersion) > 0) {
            latestVersion = tagVer;
            tagName = tags[0].name;
            releaseUrl = `https://github.com/${repo}/releases/tag/${encodeURIComponent(tagName)}`;
            source = "github_tag";
          }
        }
      }
    }
  } catch {
    // ignore network/rate-limit
  }

  const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;

  return NextResponse.json({
    ok: true,
    repo,
    branch,
    currentVersion,
    latestVersion,
    tagName,
    hasUpdate,
    source,
    releaseUrl,
    cdnBase: CDN_BASE,
  });
}

export async function POST() {
  const root = findRepoRoot();
  if (!fs.existsSync(path.join(root, ".git"))) {
    return NextResponse.json(
      {
        ok: false,
        error: "Self-update requires a git checkout or the FalconCloud Desktop app.",
      },
      { status: 400 }
    );
  }

  try {
    const steps: string[] = [];

    await execFileAsync("git", ["fetch", "origin", DEFAULT_BRANCH], {
      cwd: root,
      timeout: 30_000,
    });
    steps.push(`Fetched origin/${DEFAULT_BRANCH}`);

    await execFileAsync("git", ["pull", "--ff-only", "origin", DEFAULT_BRANCH], {
      cwd: root,
      timeout: 60_000,
    });
    steps.push(`Fast-forwarded to latest ${DEFAULT_BRANCH}`);

    await execFileAsync("npm", ["install"], {
      cwd: root,
      timeout: 180_000,
    });
    steps.push("Updated dependencies");

    await execFileAsync("npm", ["run", "build"], {
      cwd: root,
      timeout: 240_000,
    });
    steps.push("Rebuilt production bundles");

    const updatedVersion = readCurrentVersion();
    return NextResponse.json({
      ok: true,
      updatedVersion,
      steps,
      message: `Updated to v${updatedVersion}. Restart or reload to apply.`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
