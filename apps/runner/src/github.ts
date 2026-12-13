import { execFileSync } from "node:child_process";
import { buildAuthenticatedUrl, normalizeRepoInput, resolveGithubToken } from "./git.js";
import {
  detectMotokoBackendFromGithub,
  detectStackFromGithubFiles,
} from "./github-detect.js";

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
