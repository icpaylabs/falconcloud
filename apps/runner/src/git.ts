import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { detectStack } from "@falconcloud/stack-detector";
import { WORK_DIR } from "./config.js";
import { runProcess } from "./process.js";

export interface DetectedRootCandidate {
  path: string;
  framework: string;
  frameworkLabel: string;
  packageManager: string;
}

const PRIORITY_FRONTEND_DIRS = [
  "frontend",
  "web",
  "client",
  "app",
  "apps/web",
  "apps/frontend",
  "apps/site",
  "apps/docs",
  "apps/client",
  "apps/app",
  "packages/web",
  "packages/frontend",
  "packages/app",
  "site",
  "docs",
  "public",
  "src",
];

const SKIP_SCAN_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "out",
  "build",
  "backend",
  "server",
  "api",
  ".agents",
  ".claude",
]);

export function sanitizeRootDir(rootDir?: string): string {
  if (!rootDir || rootDir.trim() === "" || rootDir.trim() === "/") return ".";
  const stripped = rootDir.trim().replace(/^\/+/, "");
  const normalized = path
    .normalize(stripped)
    .replace(/^(\.\.(\/|\\|$))+/, "")
    .replace(/\/+$/, "");
  return normalized || ".";
}

export function validateRepoUrl(repoUrl: string): string {
  const trimmed = repoUrl.trim();
  const isHttpsGithub =
    /^https:\/\/(github\.com|gitlab\.com|bitbucket\.org)\/[\w.-]+\/[\w.-]+(\.git)?\/?$/i.test(
      trimmed
    );
  const isSshGit =
    /^git@(github\.com|gitlab\.com|bitbucket\.org):[\w.-]+\/[\w.-]+(\.git)?$/i.test(
      trimmed
    );
  const isLocalFile =
    trimmed.startsWith("file://") ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("./");

  if (!isHttpsGithub && !isSshGit && !isLocalFile) {
    throw new Error(
      "Unsupported repository URL. Provide a valid https://github.com/owner/repo, git@github.com:owner/repo.git, or local path."
    );
  }
  return trimmed;
}

export function normalizeRepoInput(
  rawUrl: string,
  branchInput?: string,
  rootDirInput?: string
): { repoUrl: string; branch: string; rootDir: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  const treeMatch = trimmed.match(
    /^(https:\/\/(?:github\.com|gitlab\.com|bitbucket\.org)\/[\w.-]+\/[\w.-]+)\/tree\/([^/]+)(?:\/(.+))?$/i
  );
  if (treeMatch) {
    const baseRepo = treeMatch[1];
    const urlBranch = decodeURIComponent(treeMatch[2]);
    const urlSubpath = treeMatch[3] ? decodeURIComponent(treeMatch[3]) : ".";
    const branch =
      branchInput && branchInput.trim() && branchInput.trim() !== "main"
        ? branchInput.trim()
        : urlBranch;
    const rootDir =
      rootDirInput && rootDirInput.trim() && rootDirInput.trim() !== "."
        ? sanitizeRootDir(rootDirInput)
        : sanitizeRootDir(urlSubpath);
    return { repoUrl: validateRepoUrl(baseRepo), branch, rootDir };
  }
  return {
    repoUrl: validateRepoUrl(trimmed),
    branch: branchInput?.trim() || "main",
    rootDir: sanitizeRootDir(rootDirInput),
  };
}

export function discoverFrontendRootDirs(repoRoot: string): DetectedRootCandidate[] {
  const seen = new Set<string>();
  const orderedPaths: string[] = [];

  const addIfCandidate = (relPath: string) => {
    const clean = relPath === "" ? "." : relPath;
    if (seen.has(clean)) return;
    const full = path.resolve(repoRoot, clean);
    if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) return;
    const hasPkg = fs.existsSync(path.join(full, "package.json"));
    const hasHtml = fs.existsSync(path.join(full, "index.html"));
    if (!hasPkg && !hasHtml) return;
    seen.add(clean);
    orderedPaths.push(clean);
  };

  addIfCandidate(".");
  for (const rel of PRIORITY_FRONTEND_DIRS) addIfCandidate(rel);

  for (const base of [".", "apps", "packages"]) {
    const baseDir = path.resolve(repoRoot, base);
    if (!fs.existsSync(baseDir) || !fs.statSync(baseDir).isDirectory()) continue;
    for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      if (SKIP_SCAN_DIRS.has(entry.name)) continue;
      addIfCandidate(base === "." ? entry.name : `${base}/${entry.name}`);
    }
  }

  return orderedPaths.map((rel) => {
    const detected = detectStack(path.resolve(repoRoot, rel));
    return {
      path: rel,
      framework: detected.framework,
      frameworkLabel: detected.frameworkLabel,
      packageManager: detected.packageManager,
    };
  });
}

let cachedGhStatus: { connected: boolean; checkedAt: number } | null = null;
export function isGithubCliOrEnvConnected(): boolean {
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim().length > 0) {
    return true;
  }
  const now = Date.now();
  if (cachedGhStatus && now - cachedGhStatus.checkedAt < 60_000) {
    return cachedGhStatus.connected;
  }
  let connected = false;
  try {
    const tok = execFileSync("gh", ["auth", "token"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 2000,
    }).trim();
    connected = tok.length > 0;
  } catch {
    connected = false;
  }
  cachedGhStatus = { connected, checkedAt: now };
  return connected;
}

export function redactToken(text: string, token?: string): string {
  return token ? text.split(token).join("***") : text;
}

export function resolveGithubToken(repoUrl: string, explicitToken?: string): string | undefined {
  if (explicitToken && explicitToken.trim().length > 0) return explicitToken.trim();
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim().length > 0) {
    return process.env.GITHUB_TOKEN.trim();
  }
  const match = repoUrl.match(/^https:\/\/github\.com\/([\w.-]+)\/[\w.-]+/i);
  if (!match) return undefined;
  const owner = match[1];
  for (const args of [["auth", "token", "--user", owner], ["auth", "token"]]) {
    try {
      const tok = execFileSync("gh", args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 3000,
      }).trim();
      if (tok) return tok;
    } catch {
      // gh CLI not installed or account not logged in
    }
  }
  return undefined;
}

export function buildAuthenticatedUrl(repoUrl: string, token?: string): string {
  if (!token || !/^https:\/\/github\.com\//i.test(repoUrl)) return repoUrl;
  return repoUrl.replace(
    /^https:\/\/github\.com\//i,
    `https://x-access-token:${encodeURIComponent(token)}@github.com/`
  );
}

export async function cloneRepository(
  repoUrl: string,
  branch: string,
  destDir: string,
  onLine?: (line: string, isError: boolean) => void,
  explicitToken?: string
): Promise<string> {
  const token = resolveGithubToken(repoUrl, explicitToken);
  const effectiveUrl = buildAuthenticatedUrl(repoUrl, token);
  const gitEnv: NodeJS.ProcessEnv = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
  const safeOnLine = onLine
    ? (line: string, isErr: boolean) => onLine(redactToken(line, token), isErr)
    : undefined;

  const cloneArgs = ["clone", "--depth", "1"];
  if (branch && branch.trim().length > 0) cloneArgs.push("--branch", branch.trim());
  cloneArgs.push(effectiveUrl, destDir);

  let result = await runProcess("git", cloneArgs, {
    cwd: WORK_DIR,
    env: gitEnv,
    onLine: safeOnLine,
  });

  if (result.code !== 0 && branch) {
    fs.rmSync(destDir, { recursive: true, force: true });
    result = await runProcess("git", ["clone", "--depth", "1", effectiveUrl, destDir], {
      cwd: WORK_DIR,
      env: gitEnv,
      onLine: safeOnLine,
    });
  }

  if (result.code !== 0) {
    const cleanErr = redactToken(result.stderr.trim() || result.stdout.trim(), token);
    const hint = cleanErr.includes("Repository not found")
      ? " (If this is a private repository, provide a GitHub Personal Access Token or sign in with `gh auth login`.)"
      : "";
    throw new Error(`git clone failed (exit ${result.code}): ${cleanErr}${hint}`);
  }

  const rev = await runProcess("git", ["rev-parse", "--short", "HEAD"], { cwd: destDir });
  return rev.stdout.trim() || "HEAD";
}

export function copyDirectoryRecursive(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirectoryRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export function listAllRepoDirectories(repoRoot: string): string[] {
  const dirs = new Set<string>();
  const skip = new Set([".git", "node_modules", ".next", "dist", "out"]);
  for (const entry of fs.readdirSync(repoRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || skip.has(entry.name)) continue;
    dirs.add(entry.name);
    if (entry.name === "apps" || entry.name === "packages") {
      const subBase = path.join(repoRoot, entry.name);
      for (const sub of fs.readdirSync(subBase, { withFileTypes: true })) {
        if (!sub.isDirectory() || skip.has(sub.name)) continue;
        dirs.add(`${entry.name}/${sub.name}`);
      }
    }
  }
  return Array.from(dirs).sort((a, b) => a.localeCompare(b));
}
