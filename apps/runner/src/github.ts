import { execFileSync } from "node:child_process";
import {
  FRAMEWORKS,
  getBuildCmd,
  getInstallCmd,
  type PackageManagerType,
} from "@falconcloud/stack-detector";
import { buildAuthenticatedUrl, normalizeRepoInput, resolveGithubToken } from "./git.js";

export async function handleGithubInspect(body: {
  repoUrl?: string;
  branch?: string;
  rootDir?: string;
  githubToken?: string;
}) {
  if (!body.repoUrl) throw new Error("repoUrl is required");
  const normalized = normalizeRepoInput(body.repoUrl, body.branch, body.rootDir);
  const { repoUrl, rootDir } = normalized;
  let branch = normalized.branch;
  const token = resolveGithubToken(repoUrl, body.githubToken);

  const ghMatch = repoUrl.match(
    /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i
  );

  if (ghMatch) {
    const [, owner, repo] = ghMatch;
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "FalconCloud-Runner/1.0",
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers,
      signal: AbortSignal.timeout(6000),
    });
    if (!repoRes.ok) {
      if (repoRes.status === 404 || repoRes.status === 401 || repoRes.status === 403) {
        throw new Error(
          token
            ? `GitHub API returned ${repoRes.status}. Verify repo URL and token permissions.`
            : `Repository not accessible (${repoRes.status}). If this is a private repo, connect a GitHub token.`
        );
      }
      throw new Error(`GitHub API error (${repoRes.status})`);
    }
    const repoMeta = (await repoRes.json()) as {
      default_branch?: string;
      private?: boolean;
    };

    if (!body.branch?.trim() && repoMeta.default_branch) {
      branch = repoMeta.default_branch;
    }

    const [branchesRes, contentsRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${owner}/${repo}/branches?per_page=100`, {
        headers,
        signal: AbortSignal.timeout(6000),
      }),
      fetch(
        `https://api.github.com/repos/${owner}/${repo}/contents?ref=${encodeURIComponent(branch)}`,
        { headers, signal: AbortSignal.timeout(6000) }
      ),
    ]);

    const branches: string[] = [];
    if (branchesRes.ok) {
      const bJson = (await branchesRes.json()) as Array<{ name: string }>;
      for (const b of bJson) branches.push(b.name);
    }
    if (branch && !branches.includes(branch)) branches.unshift(branch);

    const rootFiles = new Set<string>();
    const dirSet = new Set<string>();
    const monorepoParents: string[] = [];
    if (contentsRes.ok) {
      const cJson = (await contentsRes.json()) as Array<{ name: string; type: string }>;
      if (Array.isArray(cJson)) {
        for (const item of cJson) {
          if (item.type === "file") rootFiles.add(item.name);
          if (item.type === "dir") {
            dirSet.add(item.name);
            if (item.name === "apps" || item.name === "packages") {
              monorepoParents.push(item.name);
            }
          }
        }
      }
    }

    const targetFiles = new Set<string>();
    if (rootDir === ".") {
      for (const f of rootFiles) targetFiles.add(f);
    } else {
      try {
        const subContentsRes = await fetch(
          `https://api.github.com/repos/${owner}/${repo}/contents/${encodeURI(rootDir)}?ref=${encodeURIComponent(branch)}`,
          { headers, signal: AbortSignal.timeout(5000) }
        );
        if (subContentsRes.ok) {
          const sJson = (await subContentsRes.json()) as Array<{ name: string; type: string }>;
          if (Array.isArray(sJson)) {
            for (const item of sJson) {
              if (item.type === "file") targetFiles.add(item.name);
            }
          }
        }
      } catch {
        // ignore subdir fetch errors
      }
    }

    const [detectedStack, detectedBackend] = await Promise.all([
      detectStackFromGithubFiles({
        owner,
        repo,
        branch,
        rootDir,
        targetFiles,
        rootFiles,
        headers,
      }),
      detectMotokoBackendFromGithub({
        owner,
        repo,
        branch,
        rootFiles,
        dirSet,
        headers,
      }),
    ]);

    if (monorepoParents.length > 0) {
      await Promise.all(
        monorepoParents.map(async (parent) => {
          try {
            const subRes = await fetch(
              `https://api.github.com/repos/${owner}/${repo}/contents/${parent}?ref=${encodeURIComponent(branch)}`,
              { headers, signal: AbortSignal.timeout(4000) }
            );
            if (subRes.ok) {
              const sJson = (await subRes.json()) as Array<{ name: string; type: string }>;
              if (Array.isArray(sJson)) {
                for (const sub of sJson) {
                  if (sub.type === "dir") dirSet.add(`${parent}/${sub.name}`);
                }
              }
            }
          } catch {
            // ignore sub-listing errors
          }
        })
      );
    }

    return {
      ok: true,
      repoUrl,
      defaultBranch: repoMeta.default_branch ?? branch,
      branch,
      isPrivate: Boolean(repoMeta.private),
      branches,
      directories: Array.from(dirSet).sort((a, b) => a.localeCompare(b)),
      suggestedRootDir:
        normalized.rootDir !== "."
          ? normalized.rootDir
          : !detectedStack && dirSet.has("frontend")
            ? "frontend"
            : undefined,
      detectedStack,
      detectedBackend,
    };
  }

  const effectiveUrl = buildAuthenticatedUrl(repoUrl, token);
  const branches: string[] = [];
  try {
    const out = execFileSync("git", ["ls-remote", "--heads", effectiveUrl], {
      encoding: "utf8",
      timeout: 8000,
    });
    for (const line of out.split(/\r?\n/)) {
      const m = line.match(/refs\/heads\/(.+)$/);
      if (m) branches.push(m[1]);
    }
  } catch {
    if (branch) branches.push(branch);
  }

  return {
    ok: true,
    repoUrl,
    defaultBranch: branches[0] ?? branch,
    branch,
    isPrivate: false,
    branches,
    directories: [],
    suggestedRootDir: normalized.rootDir !== "." ? normalized.rootDir : undefined,
  };
}

export async function handleGithubRepos(body: { githubToken?: string }) {
  const token = resolveGithubToken("https://github.com/user/repo", body.githubToken);
  if (!token) {
    return { ok: true, connected: false, source: "none" as const, user: null, repos: [] };
  }

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "User-Agent": "FalconCloud-Runner/1.0",
  };

  const [userRes, reposRes] = await Promise.all([
    fetch("https://api.github.com/user", { headers, signal: AbortSignal.timeout(6000) }),
    fetch(
      "https://api.github.com/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member",
      { headers, signal: AbortSignal.timeout(8000) }
    ),
  ]);

  if (!userRes.ok) {
    throw new Error(`GitHub authentication failed (${userRes.status})`);
  }

  const userJson = (await userRes.json()) as {
    login: string;
    name: string | null;
    avatar_url: string;
    html_url: string;
  };

  const reposJson = reposRes.ok
    ? ((await reposRes.json()) as Array<{
        id: number;
        name: string;
        full_name: string;
        html_url: string;
        private: boolean;
        default_branch: string;
        language: string | null;
        updated_at: string;
        description: string | null;
      }>)
    : [];

  return {
    ok: true,
    connected: true,
    source: body.githubToken?.trim()
      ? ("token" as const)
      : process.env.GITHUB_TOKEN
        ? ("env" as const)
        : ("gh_cli" as const),
    user: {
      login: userJson.login,
      name: userJson.name,
      avatarUrl: userJson.avatar_url,
      htmlUrl: userJson.html_url,
    },
    repos: reposJson.map((r) => ({
      id: r.id,
      name: r.name,
      fullName: r.full_name,
      htmlUrl: r.html_url,
      isPrivate: r.private,
      defaultBranch: r.default_branch,
      language: r.language,
      updatedAt: r.updated_at,
      description: r.description,
    })),
  };
}

function detectPmFromFiles(targetFiles: Set<string>, rootFiles: Set<string>): PackageManagerType {
  const has = (f: string) => targetFiles.has(f) || rootFiles.has(f);
  if (has("pnpm-lock.yaml")) return "pnpm";
  if (has("yarn.lock")) return "yarn";
  if (has("bun.lock") || has("bun.lockb")) return "bun";
  if (has("package-lock.json") || targetFiles.has("package.json")) return "npm";
  return "none";
}

async function detectStackFromGithubFiles(opts: {
  owner: string;
  repo: string;
  branch: string;
  rootDir: string;
  targetFiles: Set<string>;
  rootFiles: Set<string>;
  headers: Record<string, string>;
}) {
  const { owner, repo, branch, rootDir, targetFiles, rootFiles, headers } = opts;
  if (targetFiles.size === 0) return null;

  const pm = detectPmFromFiles(targetFiles, rootFiles);
  const installCmd = getInstallCmd(pm);
  const buildCmd = getBuildCmd(pm, true) || "npm run build";

  for (const fw of FRAMEWORKS) {
    if (fw.configFiles.some((c) => targetFiles.has(c))) {
      return {
        framework: fw.id,
        frameworkLabel: fw.label,
        packageManager: pm === "none" ? "npm" : pm,
        installCmd: installCmd || "npm install",
        buildCmd,
        outputDir: fw.outputDir,
      };
    }
  }

  if (targetFiles.has("package.json")) {
    try {
      const pkgPath = rootDir === "." ? "package.json" : `${rootDir}/package.json`;
      const pkgRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/contents/${encodeURI(pkgPath)}?ref=${encodeURIComponent(branch)}`,
        {
          headers: { ...headers, Accept: "application/vnd.github.raw+json" },
          signal: AbortSignal.timeout(4000),
        }
      );
      if (pkgRes.ok) {
        const pkg = (await pkgRes.json()) as {
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
          scripts?: Record<string, string>;
        };
        const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
        const hasBuild = Boolean(pkg.scripts?.build);
        for (const fw of FRAMEWORKS) {
          if (fw.dependencies.some((d) => d in allDeps)) {
            return {
              framework: fw.id,
              frameworkLabel: fw.label,
              packageManager: pm,
              installCmd,
              buildCmd: getBuildCmd(pm, hasBuild) || buildCmd,
              outputDir: fw.outputDir,
            };
          }
        }
      }
    } catch {
      // ignore package.json fetch errors
    }
  }

  if (targetFiles.has("index.html")) {
    return {
      framework: "static",
      frameworkLabel: "Static HTML",
      packageManager: pm,
      installCmd: "",
      buildCmd: "",
      outputDir: ".",
    };
  }

  return null;
}

async function detectMotokoBackendFromGithub(opts: {
  owner: string;
  repo: string;
  branch: string;
  rootFiles: Set<string>;
  dirSet: Set<string>;
  headers: Record<string, string>;
}) {
  const { owner, repo, branch, rootFiles, dirSet, headers } = opts;

  if (rootFiles.has("dfx.json")) {
    try {
      const dfxRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/contents/dfx.json?ref=${encodeURIComponent(branch)}`,
        {
          headers: { ...headers, Accept: "application/vnd.github.raw+json" },
          signal: AbortSignal.timeout(4000),
        }
      );
      if (dfxRes.ok) {
        const dfx = (await dfxRes.json()) as {
          canisters?: Record<string, { type?: string; main?: string }>;
        };
        for (const [name, cfg] of Object.entries(dfx.canisters ?? {})) {
          if (cfg?.type === "motoko") {
            const mainFile = cfg.main ?? null;
            const backendDir = mainFile?.includes("/") ? mainFile.split("/")[0] : ".";
            return {
              detected: true,
              backendDir,
              entryFile: mainFile,
              hasIcpYaml: rootFiles.has("icp.yaml"),
              hasFalconYaml: rootFiles.has("falcon.yaml"),
              hasDfxJson: true,
              hasMopsToml: rootFiles.has("mops.toml"),
              canisterName: name,
            };
          }
        }
      }
    } catch {
      // ignore dfx.json parse errors
    }
  }

  if (dirSet.has("backend")) {
    try {
      const backendRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/contents/backend?ref=${encodeURIComponent(branch)}`,
        { headers, signal: AbortSignal.timeout(4000) }
      );
      if (backendRes.ok) {
        const items = (await backendRes.json()) as Array<{ name: string; type: string }>;
        if (Array.isArray(items)) {
          const names = new Set(items.map((i) => i.name));
          if (names.has("mops.toml") || names.has("src") || names.has("main.mo")) {
            return {
              detected: true,
              backendDir: "backend",
              entryFile: names.has("main.mo") ? "backend/main.mo" : "backend/src/main.mo",
              hasIcpYaml: rootFiles.has("icp.yaml"),
              hasFalconYaml: rootFiles.has("falcon.yaml"),
              hasDfxJson: rootFiles.has("dfx.json"),
              hasMopsToml: rootFiles.has("mops.toml") || names.has("mops.toml"),
              canisterName: "backend",
            };
          }
        }
      }
    } catch {
      // ignore backend dir errors
    }
  }

  return null;
}
