import fs from "node:fs";
import path from "node:path";
import { detectStack } from "@falconcloud/stack-detector";
import { WORK_DIR } from "./config.js";
import {
  cloneRepository,
  discoverFrontendRootDirs,
  listAllRepoDirectories,
  normalizeRepoInput,
  resolveGithubToken,
} from "./git.js";

async function tryFastGithubDetect(
  repoUrl: string,
  requestedBranch: string,
  requestedRootDir: string,
  explicitToken?: string
) {
  const ghMatch = repoUrl.match(
    /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i
  );
  if (!ghMatch) return null;

  const [, owner, repo] = ghMatch;
  const token = resolveGithubToken(repoUrl, explicitToken);
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "FalconCloud-Runner/1.0",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers,
    signal: AbortSignal.timeout(5000),
  });
  if (!repoRes.ok) return null;

  const repoMeta = (await repoRes.json()) as {
    default_branch?: string;
    private?: boolean;
  };
  const branch = requestedBranch.trim() || repoMeta.default_branch || "main";

  const [branchesRes, treeRes] = await Promise.all([
    fetch(`https://api.github.com/repos/${owner}/${repo}/branches?per_page=100`, {
      headers,
      signal: AbortSignal.timeout(5000),
    }).catch(() => null),
    fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      { headers, signal: AbortSignal.timeout(6000) }
    ),
  ]);
  if (!treeRes.ok) return null;

  const treeData = (await treeRes.json()) as {
    sha?: string;
    tree?: Array<{ path?: string; type?: string }>;
  };
  const entries = treeData.tree ?? [];
  const branches =
    branchesRes && branchesRes.ok
      ? ((await branchesRes.json()) as Array<{ name?: string }>)
          .map((b) => b.name)
          .filter((n): n is string => Boolean(n))
      : [branch];

  const filePaths = new Set(
    entries.filter((e) => e.type === "blob" && e.path).map((e) => e.path as string)
  );
  const dirSet = new Set<string>();
  for (const e of entries) {
    if (e.type === "tree" && e.path) {
      const depth = e.path.split("/").length;
      if (
        depth === 1 ||
        (depth === 2 && (e.path.startsWith("apps/") || e.path.startsWith("packages/")))
      ) {
        if (!e.path.startsWith(".")) dirSet.add(e.path);
      }
    }
  }
  const allDirectories = Array.from(dirSet).sort((a, b) => a.localeCompare(b));
  const candidateRoots = [".", ...allDirectories].filter((dir) => {
    const prefix = dir === "." ? "" : `${dir}/`;
    return filePaths.has(`${prefix}package.json`) || filePaths.has(`${prefix}index.html`);
  });

  const tmpDir = fs.mkdtempSync(path.join(WORK_DIR, "fast-detect-"));
  try {
    const fetchRaw = async (relPath: string): Promise<boolean> => {
      if (!filePaths.has(relPath)) return false;
      const url = `https://api.github.com/repos/${owner}/${repo}/contents/${relPath
        .split("/")
        .map(encodeURIComponent)
        .join("/")}?ref=${encodeURIComponent(branch)}`;
      const r = await fetch(url, {
        headers: { ...headers, Accept: "application/vnd.github.raw+json" },
        signal: AbortSignal.timeout(4000),
      });
      if (!r.ok) return false;
      const fullPath = path.join(tmpDir, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, await r.text(), "utf8");
      return true;
    };

    const touchIfExists = (relPath: string) => {
      if (!filePaths.has(relPath)) return;
      const fullPath = path.join(tmpDir, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      if (!fs.existsSync(fullPath)) fs.writeFileSync(fullPath, "", "utf8");
    };

    await Promise.all(
      candidateRoots.slice(0, 5).flatMap((dir) => {
        const prefix = dir === "." ? "" : `${dir}/`;
        touchIfExists(`${prefix}pnpm-lock.yaml`);
        touchIfExists(`${prefix}yarn.lock`);
        touchIfExists(`${prefix}bun.lock`);
        touchIfExists(`${prefix}bun.lockb`);
        touchIfExists(`${prefix}package-lock.json`);
        touchIfExists(`${prefix}index.html`);
        return [
          fetchRaw(`${prefix}package.json`),
          fetchRaw(`${prefix}next.config.ts`),
          fetchRaw(`${prefix}next.config.mjs`),
          fetchRaw(`${prefix}next.config.js`),
          fetchRaw(`${prefix}next.config.cjs`),
        ];
      })
    );

    const detectedRootDirs = discoverFrontendRootDirs(tmpDir);
    let rootDir = requestedRootDir;
    let autoSelectedRootDir = false;
    const rootHasManifest = filePaths.has("package.json") || filePaths.has("index.html");
    if (rootDir === "." && !rootHasManifest && detectedRootDirs.length > 0) {
      rootDir = detectedRootDirs[0].path;
      autoSelectedRootDir = true;
    }

    const targetDir = path.resolve(tmpDir, rootDir);
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
    const detection = detectStack(targetDir);

    return {
      ok: true,
      repoUrl,
      branch,
      rootDir,
      autoSelectedRootDir,
      detectedRootDirs,
      allDirectories,
      branches,
      isPrivate: Boolean(repoMeta.private),
      commitSha: treeData.sha ? treeData.sha.slice(0, 7) : "HEAD",
      detection,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function handleDetect(body: {
  repoUrl?: string;
  branch?: string;
  rootDir?: string;
  githubToken?: string;
}) {
  if (!body.repoUrl) throw new Error("repoUrl is required");
  const normalized = normalizeRepoInput(body.repoUrl, body.branch, body.rootDir);
  const { repoUrl, branch } = normalized;
  let rootDir = normalized.rootDir;

  try {
    const fast = await tryFastGithubDetect(
      repoUrl,
      body.branch?.trim() ? branch : "",
      rootDir,
      body.githubToken
    );
    if (fast) return fast;
  } catch {
    // fallback to git clone below
  }

  const tmpDir = fs.mkdtempSync(path.join(WORK_DIR, "detect-"));
  try {
    const commitSha = await cloneRepository(repoUrl, branch, tmpDir, undefined, body.githubToken);
    const detectedRootDirs = discoverFrontendRootDirs(tmpDir);
    let autoSelectedRootDir = false;

    const rootHasManifest =
      fs.existsSync(path.join(tmpDir, "package.json")) ||
      fs.existsSync(path.join(tmpDir, "index.html"));
    if (rootDir === "." && !rootHasManifest && detectedRootDirs.length > 0) {
      rootDir = detectedRootDirs[0].path;
      autoSelectedRootDir = true;
    }

    const targetDir = path.resolve(tmpDir, rootDir);
    if (!fs.existsSync(targetDir)) {
      throw new Error(`Root directory "${rootDir}" was not found in repository`);
    }
    return {
      ok: true,
      repoUrl,
      branch,
      rootDir,
      autoSelectedRootDir,
      detectedRootDirs,
      allDirectories: listAllRepoDirectories(tmpDir),
      commitSha,
      detection: detectStack(targetDir),
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
