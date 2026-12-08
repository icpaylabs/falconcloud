import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import dns from "node:dns";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {
  collectDirectoryAssets,
  deployDirectoryToAssetCanister,
  guessContentType,
  type AssetCanisterActor,
} from "@falconcloud/icp-deployer";
import { detectStack } from "@falconcloud/stack-detector";

const PORT = Number(process.env.RUNNER_PORT ?? 4001);
const HOST = process.env.RUNNER_HOST ?? "0.0.0.0";
const WORK_DIR = path.resolve(
  process.env.RUNNER_WORK_DIR ?? path.join(os.tmpdir(), "falconcloud-runner")
);
const ARTIFACTS_DIR = path.join(WORK_DIR, "artifacts");
const PREVIEW_DIR = path.join(WORK_DIR, "previews");

fs.mkdirSync(WORK_DIR, { recursive: true });
fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

interface LogEvent {
  deploymentId: string;
  phase: string;
  level: "info" | "warn" | "error" | "success";
  message: string;
  timestamp: number;
}

const logBus = new EventEmitter();
logBus.setMaxListeners(200);

function validateRepoUrl(repoUrl: string): string {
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

function normalizeRepoInput(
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
    return {
      repoUrl: validateRepoUrl(baseRepo),
      branch,
      rootDir,
    };
  }
  return {
    repoUrl: validateRepoUrl(trimmed),
    branch: branchInput?.trim() || "main",
    rootDir: sanitizeRootDir(rootDirInput),
  };
}

interface DetectedRootCandidate {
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
  "packages/web",
  "packages/frontend",
  "site",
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

function discoverFrontendRootDirs(repoRoot: string): DetectedRootCandidate[] {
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
  for (const rel of PRIORITY_FRONTEND_DIRS) {
    addIfCandidate(rel);
  }

  // Scan top-level and apps/*, packages/* subdirectories for additional packages
  const scanBases = [".", "apps", "packages"];
  for (const base of scanBases) {
    const baseDir = path.resolve(repoRoot, base);
    if (!fs.existsSync(baseDir) || !fs.statSync(baseDir).isDirectory()) continue;
    for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      if (SKIP_SCAN_DIRS.has(entry.name)) continue;
      const rel = base === "." ? entry.name : `${base}/${entry.name}`;
      addIfCandidate(rel);
    }
  }

  const results: DetectedRootCandidate[] = [];
  for (const rel of orderedPaths) {
    const full = path.resolve(repoRoot, rel);
    const detected = detectStack(full);
    results.push({
      path: rel,
      framework: detected.framework,
      frameworkLabel: detected.frameworkLabel,
      packageManager: detected.packageManager,
    });
  }
  return results;
}

let cachedGhStatus: { connected: boolean; checkedAt: number } | null = null;
function isGithubCliOrEnvConnected(): boolean {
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

function redactToken(text: string, token?: string): string {
  if (!token) return text;
  return text.split(token).join("***");
}

function resolveGithubToken(repoUrl: string, explicitToken?: string): string | undefined {
  if (explicitToken && explicitToken.trim().length > 0) {
    return explicitToken.trim();
  }
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN.trim().length > 0) {
    return process.env.GITHUB_TOKEN.trim();
  }
  const match = repoUrl.match(/^https:\/\/github\.com\/([\w.-]+)\/[\w.-]+/i);
  if (!match) return undefined;
  const owner = match[1];
  // Try matching the repo owner's gh CLI keyring account first, then default gh account
  for (const args of [
    ["auth", "token", "--user", owner],
    ["auth", "token"],
  ]) {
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

function buildAuthenticatedUrl(repoUrl: string, token?: string): string {
  if (!token || !/^https:\/\/github\.com\//i.test(repoUrl)) {
    return repoUrl;
  }
  return repoUrl.replace(
    /^https:\/\/github\.com\//i,
    `https://x-access-token:${encodeURIComponent(token)}@github.com/`
  );
}

function sanitizeRootDir(rootDir?: string): string {
  if (!rootDir || rootDir.trim() === "" || rootDir.trim() === "/") return ".";
  const normalized = path.normalize(rootDir.trim()).replace(/^(\.\.(\/|\\|$))+/, "");
  return normalized || ".";
}

function runProcess(
  command: string,
  args: string[],
  options: {
    cwd: string;
    env?: NodeJS.ProcessEnv;
    onLine?: (line: string, isError: boolean) => void;
    shell?: boolean;
  }
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      shell: options.shell ?? false,
    });

    let stdout = "";
    let stderr = "";
    let outBuf = "";
    let errBuf = "";

    child.stdout?.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stdout += text;
      outBuf += text;
      const lines = outBuf.split(/\r?\n/);
      outBuf = lines.pop() ?? "";
      for (const line of lines) {
        if (line.trim().length > 0) options.onLine?.(line, false);
      }
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stderr += text;
      errBuf += text;
      const lines = errBuf.split(/\r?\n/);
      errBuf = lines.pop() ?? "";
      for (const line of lines) {
        if (line.trim().length > 0) options.onLine?.(line, true);
      }
    });

    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (outBuf.trim().length > 0) options.onLine?.(outBuf.trim(), false);
      if (errBuf.trim().length > 0) options.onLine?.(errBuf.trim(), true);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

async function emitCallback(
  callbackBaseUrl: string,
  endpointPath: string,
  body: Record<string, unknown>
): Promise<void> {
  try {
    const url = `${callbackBaseUrl.replace(/\/$/, "")}${endpointPath}`;
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error(`[runner] callback failed (${endpointPath}):`, err);
  }
}

function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*m/g, "");
}

const logBatchMap = new Map<
  string,
  {
    callbackBaseUrl: string;
    events: Array<{ phase: string; level: string; message: string; status?: string }>;
    timer: ReturnType<typeof setTimeout> | null;
  }
>();

async function flushLogBatch(deploymentId: string): Promise<void> {
  const entry = logBatchMap.get(deploymentId);
  if (!entry) return;
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  if (entry.events.length === 0) return;
  const events = entry.events.splice(0, entry.events.length);
  await emitCallback(
    entry.callbackBaseUrl,
    `/api/deployments/${deploymentId}/runner-events`,
    { events }
  );
}

async function sendLog(
  callbackBaseUrl: string,
  deploymentId: string,
  phase: string,
  level: LogEvent["level"],
  message: string,
  status?: string
): Promise<void> {
  const cleanMessage = stripAnsi(message);
  const evt: LogEvent = {
    deploymentId,
    phase,
    level,
    message: cleanMessage,
    timestamp: Date.now(),
  };
  logBus.emit(`log:${deploymentId}`, evt);

  let entry = logBatchMap.get(deploymentId);
  if (!entry) {
    entry = { callbackBaseUrl, events: [], timer: null };
    logBatchMap.set(deploymentId, entry);
  }
  entry.callbackBaseUrl = callbackBaseUrl;
  entry.events.push({ phase, level, message: cleanMessage, status });

  if (status || entry.events.length >= 25) {
    await flushLogBatch(deploymentId);
    if (status === "failed" || status === "cancelled" || status === "live") {
      logBatchMap.delete(deploymentId);
    }
    return;
  }

  if (!entry.timer) {
    entry.timer = setTimeout(() => {
      void flushLogBatch(deploymentId);
    }, 300);
  }
}

async function cloneRepository(
  repoUrl: string,
  branch: string,
  destDir: string,
  onLine?: (line: string, isError: boolean) => void,
  explicitToken?: string
): Promise<string> {
  const token = resolveGithubToken(repoUrl, explicitToken);
  const effectiveUrl = buildAuthenticatedUrl(repoUrl, token);
  const gitEnv: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
  };
  const safeOnLine = onLine
    ? (line: string, isErr: boolean) => onLine(redactToken(line, token), isErr)
    : undefined;

  const cloneArgs = ["clone", "--depth", "1"];
  if (branch && branch.trim().length > 0) {
    cloneArgs.push("--branch", branch.trim());
  }
  cloneArgs.push(effectiveUrl, destDir);

  let result = await runProcess("git", cloneArgs, {
    cwd: WORK_DIR,
    env: gitEnv,
    onLine: safeOnLine,
  });

  // Fallback if specified branch doesn't exist (e.g., master vs main)
  if (result.code !== 0 && branch) {
    fs.rmSync(destDir, { recursive: true, force: true });
    result = await runProcess(
      "git",
      ["clone", "--depth", "1", effectiveUrl, destDir],
      {
        cwd: WORK_DIR,
        env: gitEnv,
        onLine: safeOnLine,
      }
    );
  }

  if (result.code !== 0) {
    const rawErr = result.stderr.trim() || result.stdout.trim();
    const cleanErr = redactToken(rawErr, token);
    const hint = cleanErr.includes("Repository not found")
      ? " (If this is a private repository, provide a GitHub Personal Access Token or sign in with `gh auth login`.)"
      : "";
    throw new Error(`git clone failed (exit ${result.code}): ${cleanErr}${hint}`);
  }

  const rev = await runProcess("git", ["rev-parse", "--short", "HEAD"], {
    cwd: destDir,
  });
  return rev.stdout.trim() || "HEAD";
}

function copyDirectoryRecursive(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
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
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const repoRes = await fetch(
    `https://api.github.com/repos/${owner}/${repo}`,
    { headers, signal: AbortSignal.timeout(5000) }
  );
  if (!repoRes.ok) return null;

  const repoMeta = (await repoRes.json()) as {
    default_branch?: string;
    private?: boolean;
  };
  const branch = requestedBranch.trim() || repoMeta.default_branch || "main";

  const [branchesRes, treeRes] = await Promise.all([
    fetch(
      `https://api.github.com/repos/${owner}/${repo}/branches?per_page=100`,
      { headers, signal: AbortSignal.timeout(5000) }
    ).catch(() => null),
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
    entries
      .filter((e) => e.type === "blob" && e.path)
      .map((e) => e.path as string)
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

  // Fetch up to 6 key manifest files in parallel (raw content, tiny payloads)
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
      const text = await r.text();
      const fullPath = path.join(tmpDir, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, text, "utf8");
      return true;
    };

    const touchIfExists = (relPath: string) => {
      if (!filePaths.has(relPath)) return;
      const fullPath = path.join(tmpDir, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      if (!fs.existsSync(fullPath)) fs.writeFileSync(fullPath, "", "utf8");
    };

    // Materialize manifests for candidate roots so discoverFrontendRootDirs & detectStack work identically
    const rootsToFetch = candidateRoots.slice(0, 5);
    await Promise.all(
      rootsToFetch.flatMap((dir) => {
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
    const rootHasManifest =
      filePaths.has("package.json") || filePaths.has("index.html");
    if (rootDir === "." && !rootHasManifest && detectedRootDirs.length > 0) {
      rootDir = detectedRootDirs[0].path;
      autoSelectedRootDir = true;
    }

    const targetDir = path.resolve(tmpDir, rootDir);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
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

async function handleDetect(body: {
  repoUrl?: string;
  branch?: string;
  rootDir?: string;
  githubToken?: string;
}) {
  if (!body.repoUrl) {
    throw new Error("repoUrl is required");
  }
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
    // fallback to full git clone below
  }

  const tmpDir = fs.mkdtempSync(path.join(WORK_DIR, "detect-"));
  try {
    const commitSha = await cloneRepository(
      repoUrl,
      branch,
      tmpDir,
      undefined,
      body.githubToken
    );
    const detectedRootDirs = discoverFrontendRootDirs(tmpDir);
    let autoSelectedRootDir = false;

    // If rootDir is "." and root has no package.json / index.html, auto-select the best frontend subdir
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
    const detection = detectStack(targetDir);
    const allDirectories = listAllRepoDirectories(tmpDir);
    return {
      ok: true,
      repoUrl,
      branch,
      rootDir,
      autoSelectedRootDir,
      detectedRootDirs,
      allDirectories,
      commitSha,
      detection,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function listAllRepoDirectories(repoRoot: string): string[] {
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

async function handleGithubInspect(body: {
  repoUrl?: string;
  branch?: string;
  githubToken?: string;
}) {
  if (!body.repoUrl) {
    throw new Error("repoUrl is required");
  }
  const normalized = normalizeRepoInput(body.repoUrl, body.branch);
  const { repoUrl } = normalized;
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
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const repoRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}`,
      { headers, signal: AbortSignal.timeout(6000) }
    );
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
      description?: string | null;
    };

    if (!body.branch?.trim() && repoMeta.default_branch) {
      branch = repoMeta.default_branch;
    }

    const [branchesRes, contentsRes] = await Promise.all([
      fetch(
        `https://api.github.com/repos/${owner}/${repo}/branches?per_page=100`,
        { headers, signal: AbortSignal.timeout(6000) }
      ),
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
    if (branch && !branches.includes(branch)) {
      branches.unshift(branch);
    }

    const dirSet = new Set<string>();
    const monorepoParents: string[] = [];
    if (contentsRes.ok) {
      const cJson = (await contentsRes.json()) as Array<{
        name: string;
        type: string;
      }>;
      if (Array.isArray(cJson)) {
        for (const item of cJson) {
          if (item.type === "dir") {
            dirSet.add(item.name);
            if (item.name === "apps" || item.name === "packages") {
              monorepoParents.push(item.name);
            }
          }
        }
      }
    }

    if (monorepoParents.length > 0) {
      await Promise.all(
        monorepoParents.map(async (parent) => {
          try {
            const subRes = await fetch(
              `https://api.github.com/repos/${owner}/${repo}/contents/${parent}?ref=${encodeURIComponent(branch)}`,
              { headers, signal: AbortSignal.timeout(4000) }
            );
            if (subRes.ok) {
              const sJson = (await subRes.json()) as Array<{
                name: string;
                type: string;
              }>;
              if (Array.isArray(sJson)) {
                for (const sub of sJson) {
                  if (sub.type === "dir") {
                    dirSet.add(`${parent}/${sub.name}`);
                  }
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
      suggestedRootDir: normalized.rootDir !== "." ? normalized.rootDir : undefined,
    };
  }

  // Fallback for non-GitHub git remotes using git ls-remote --heads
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

async function handleGithubRepos(body: { githubToken?: string }) {
  const token = resolveGithubToken("https://github.com/user/repo", body.githubToken);
  if (!token) {
    return {
      ok: true,
      connected: false,
      source: "none" as const,
      user: null,
      repos: [],
    };
  }

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "User-Agent": "FalconCloud-Runner/1.0",
  };

  const [userRes, reposRes] = await Promise.all([
    fetch("https://api.github.com/user", {
      headers,
      signal: AbortSignal.timeout(6000),
    }),
    fetch(
      "https://api.github.com/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member",
      {
        headers,
        signal: AbortSignal.timeout(8000),
      }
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

interface BuildJobInput {
  deploymentId: string;
  repoUrl: string;
  branch: string;
  rootDir: string;
  installCmd: string;
  buildCmd: string;
  outputDir: string;
  envVars: Array<{ key: string; value: string }>;
  callbackBaseUrl: string;
  githubToken?: string;
}

function autoAdaptNextForStaticExport(projectDir: string): string[] {
  const actions: string[] = [];
  const candidates = [
    "next.config.ts",
    "next.config.mjs",
    "next.config.js",
    "next.config.cjs",
  ];

  let foundConfig: string | null = null;
  for (const name of candidates) {
    if (fs.existsSync(path.join(projectDir, name))) {
      foundConfig = name;
      break;
    }
  }

  if (!foundConfig) {
    fs.writeFileSync(
      path.join(projectDir, "next.config.mjs"),
      `export default { output: "export", trailingSlash: true, images: { unoptimized: true } };\n`,
      "utf8"
    );
    actions.push('Created next.config.mjs with output: "export", trailingSlash: true & images.unoptimized: true');
  } else {
    const configPath = path.join(projectDir, foundConfig);
    const content = fs.readFileSync(configPath, "utf8");
    const hasExport = /output\s*:\s*["'`]export["'`]/.test(content);
    if (!hasExport) {
      const ext = path.extname(foundConfig);
      const origName = `_falcon_orig_next.config${ext}`;
      fs.renameSync(configPath, path.join(projectDir, origName));

      if (ext === ".cjs" || (ext === ".js" && content.includes("module.exports"))) {
        fs.writeFileSync(
          configPath,
          `const orig = require("./${origName}");
const base = orig && orig.default ? orig.default : orig;
const wrap = (cfg) => {
  const { rewrites: _rw, redirects: _rd, headers: _hd, ...rest } = cfg || {};
  const exp = rest.experimental ? { ...rest.experimental, inlineCss: false } : undefined;
  return {
    ...rest,
    ...(exp ? { experimental: exp } : {}),
    output: "export",
    trailingSlash: true,
    images: { ...(rest.images || {}), unoptimized: true },
  };
};
module.exports = typeof base === "function"
  ? async (...args) => wrap(await base(...args))
  : wrap(base);
`,
          "utf8"
        );
      } else {
        const importSpecifier = ext === ".ts" ? "./_falcon_orig_next.config" : `./${origName}`;
        fs.writeFileSync(
          configPath,
          `// @ts-nocheck
import orig from "${importSpecifier}";
const rawOrig = orig;
const wrap = (cfg) => {
  const { rewrites: _rw, redirects: _rd, headers: _hd, ...rest } = cfg || {};
  const exp = rest.experimental ? { ...rest.experimental, inlineCss: false } : undefined;
  return {
    ...rest,
    ...(exp ? { experimental: exp } : {}),
    output: "export",
    trailingSlash: true,
    images: { ...(rest.images || {}), unoptimized: true },
  };
};
const exported = typeof rawOrig === "function"
  ? async (...args) => wrap(await rawOrig(...args))
  : wrap(rawOrig);
export default exported;
`,
          "utf8"
        );
      }
      actions.push(`Auto-injected output: "export", trailingSlash: true, images.unoptimized & disabled inlineCss into ${foundConfig}`);
    }
  }

  // Exclude dynamic server-only API routes in ephemeral sandbox so static export succeeds
  const apiDirs = [
    path.join(projectDir, "app", "api"),
    path.join(projectDir, "src", "app", "api"),
    path.join(projectDir, "pages", "api"),
    path.join(projectDir, "src", "pages", "api"),
  ];
  for (const apiDir of apiDirs) {
    if (fs.existsSync(apiDir)) {
      const rel = path.relative(projectDir, apiDir);
      fs.rmSync(apiDir, { recursive: true, force: true });
      actions.push(`Excluded server-only ${rel}/ in ephemeral sandbox for static ICP export`);
    }
  }

  // Adapt App Router pages/layouts for static export (force-dynamic -> force-static & missing generateStaticParams)
  const appRoots = [
    path.join(projectDir, "app"),
    path.join(projectDir, "src", "app"),
  ].filter((d) => fs.existsSync(d));

  function walkAppDir(dir: string, dynamicParams: string[]): void {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const nextParams = [...dynamicParams];
        const dynMatch = entry.name.match(/^\[(?:\.\.\.)?([^\]]+)\]$/);
        if (dynMatch) {
          nextParams.push(dynMatch[1]);
        }
        walkAppDir(fullPath, nextParams);
      } else if (
        entry.isFile() &&
        /\.(tsx|ts|jsx|js)$/.test(entry.name)
      ) {
        let content = fs.readFileSync(fullPath, "utf8");
        let modified = false;

        if (/export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/.test(content)) {
          content = content.replace(
            /export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/g,
            'export const dynamic = "force-static"'
          );
          modified = true;
          actions.push(
            `Converted force-dynamic -> force-static in ${path.relative(projectDir, fullPath)}`
          );
        }

        const isMetadataOrRouteFile =
          /^(robots|sitemap|manifest|opengraph-image|twitter-image|icon|apple-icon|route)\.(tsx|ts|jsx|js)$/.test(
            entry.name
          );
        if (
          isMetadataOrRouteFile &&
          !/export\s+const\s+(dynamic|revalidate)\s*=/.test(content)
        ) {
          content = `${content}\nexport const dynamic = "force-static";\n`;
          modified = true;
          actions.push(
            `Added export const dynamic = "force-static" to ${path.relative(projectDir, fullPath)}`
          );
        }

        if (modified) {
          fs.writeFileSync(fullPath, content, "utf8");
        }

        const isPageFile = /^page\.(tsx|ts|jsx|js)$/.test(entry.name);
        if (
          isPageFile &&
          dynamicParams.length > 0 &&
          !/generateStaticParams/.test(content)
        ) {
          const isClient = /^\s*["']use client["']/.test(content);
          const rel = path.relative(projectDir, fullPath);
          if (isClient) {
            const ext = path.extname(entry.name);
            const clientFile = `_falcon_client_page${ext}`;
            fs.renameSync(fullPath, path.join(dir, clientFile));
            const placeholderObj = Object.fromEntries(
              dynamicParams.map((p) => [p, "_"])
            );
            fs.writeFileSync(
              fullPath,
              `import ClientPage from "./_falcon_client_page";
export function generateStaticParams() {
  return [${JSON.stringify(placeholderObj)}];
}
export default function Page() {
  return <ClientPage />;
}
`,
              "utf8"
            );
            actions.push(
              `Wrapped client dynamic route ${rel} with generateStaticParams()`
            );
          } else {
            const placeholderObj = Object.fromEntries(
              dynamicParams.map((p) => [p, "_"])
            );
            fs.writeFileSync(
              fullPath,
              `${content}\nexport async function generateStaticParams() { return [${JSON.stringify(placeholderObj)}]; }\n`,
              "utf8"
            );
            actions.push(
              `Injected generateStaticParams() into dynamic route ${rel}`
            );
          }
        }
      }
    }
  }

  for (const appRoot of appRoots) {
    walkAppDir(appRoot, []);
  }

  return actions;
}

async function executeBuildJob(input: BuildJobInput): Promise<void> {
  const { deploymentId, callbackBaseUrl } = input;
  const jobDir = path.join(WORK_DIR, deploymentId);
  const repoDir = path.join(jobDir, "repo");
  const artifactDir = path.join(jobDir, "artifact");

  fs.rmSync(jobDir, { recursive: true, force: true });
  fs.mkdirSync(jobDir, { recursive: true });

  const envFilesCreated: string[] = [];

  try {
    const normalized = normalizeRepoInput(input.repoUrl, input.branch, input.rootDir);
    const repoUrl = normalized.repoUrl;
    const branch = normalized.branch;
    const rootDir = normalized.rootDir;

    // 1. Cloning
    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "cloning",
      "info",
      `Cloning ${repoUrl} (branch: ${branch})...`,
      "cloning"
    );

    const commitSha = await cloneRepository(
      repoUrl,
      branch,
      repoDir,
      (line) => {
        void sendLog(callbackBaseUrl, deploymentId, "cloning", "info", line);
      },
      input.githubToken
    );

    let effectiveRootDir = rootDir;
    const rootHasManifest =
      fs.existsSync(path.join(repoDir, "package.json")) ||
      fs.existsSync(path.join(repoDir, "index.html"));
    if (effectiveRootDir === "." && !rootHasManifest) {
      const candidates = discoverFrontendRootDirs(repoDir);
      if (candidates.length > 0) {
        effectiveRootDir = candidates[0].path;
        await sendLog(
          callbackBaseUrl,
          deploymentId,
          "cloning",
          "info",
          `[Auto-Detect] Selected frontend directory: ${effectiveRootDir}/`
        );
      }
    }

    const projectDir = path.resolve(repoDir, effectiveRootDir);
    if (!fs.existsSync(projectDir)) {
      throw new Error(`Root directory "${effectiveRootDir}" does not exist in repo`);
    }

    const hasPackageJson = fs.existsSync(path.join(projectDir, "package.json"));
    const detected = detectStack(projectDir);
    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "cloning",
      "success",
      `Cloned commit ${commitSha} — detected ${detected.frameworkLabel} (${detected.packageManager}).`
    );

    if (detected.framework === "nextjs") {
      const adaptations = autoAdaptNextForStaticExport(projectDir);
      for (const action of adaptations) {
        await sendLog(
          callbackBaseUrl,
          deploymentId,
          "cloning",
          "info",
          `[Auto-Adapt] ${action}`
        );
      }
    }

    // Inject .env.local inside isolated workspace with a clean sandbox environment
    const injectedEnv: NodeJS.ProcessEnv = {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      USER: process.env.USER,
      TMPDIR: process.env.TMPDIR,
      LANG: process.env.LANG ?? "en_US.UTF-8",
      CI: "true",
      NEXT_TELEMETRY_DISABLED: "1",
      ICP_STATIC_EXPORT: "1",
    };
    if (input.envVars && input.envVars.length > 0) {
      const envContent = input.envVars
        .map((e) => `${e.key}=${JSON.stringify(e.value)}`)
        .join("\n");
      const envLocalPath = path.join(projectDir, ".env.local");
      fs.writeFileSync(envLocalPath, `${envContent}\n`, { mode: 0o600 });
      envFilesCreated.push(envLocalPath);
      for (const e of input.envVars) {
        injectedEnv[e.key] = e.value;
      }
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "installing",
        "info",
        `Injected ${input.envVars.length} encrypted environment variable(s) into ephemeral sandbox.`
      );
    }

    // 2. Installing
    const installCmd = hasPackageJson
      ? input.installCmd?.trim() || detected.installCmd
      : "";
    if (installCmd) {
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "installing",
        "info",
        `Running: ${installCmd}`,
        "installing"
      );
      const installRes = await runProcess(installCmd, [], {
        cwd: projectDir,
        env: injectedEnv,
        shell: true,
        onLine: (line, isErr) => {
          void sendLog(
            callbackBaseUrl,
            deploymentId,
            "installing",
            isErr ? "warn" : "info",
            line
          );
        },
      });
      if (installRes.code !== 0) {
        throw new Error(`Install command failed with exit code ${installRes.code}`);
      }
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "installing",
        "success",
        "Dependencies installed cleanly."
      );
    } else {
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "installing",
        "info",
        "Static project detected — skipping package installation.",
        "installing"
      );
    }

    // 3. Building
    const buildCmd = hasPackageJson
      ? input.buildCmd?.trim() || detected.buildCmd
      : "";
    if (buildCmd) {
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "building",
        "info",
        `Running: ${buildCmd}`,
        "building"
      );
      const buildRes = await runProcess(buildCmd, [], {
        cwd: projectDir,
        env: injectedEnv,
        shell: true,
        onLine: (line, isErr) => {
          void sendLog(
            callbackBaseUrl,
            deploymentId,
            "building",
            isErr ? "warn" : "info",
            line
          );
        },
      });
      if (buildRes.code !== 0) {
        throw new Error(`Build command failed with exit code ${buildRes.code}`);
      }
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "building",
        "success",
        "Production static bundle built successfully."
      );
    } else {
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "building",
        "info",
        "Packaging static HTML assets directly.",
        "building"
      );
    }

    // Wipe injected .env files immediately after build
    for (const file of envFilesCreated) {
      if (fs.existsSync(file)) fs.rmSync(file, { force: true });
    }

    const rawOut = input.outputDir?.trim();
    const outRel = !hasPackageJson
      ? "."
      : rawOut && !(detected.framework === "nextjs" && rawOut === "dist")
        ? rawOut
        : detected.outputDir || ".";
    const builtOutDir = path.resolve(projectDir, outRel);
    if (!fs.existsSync(builtOutDir)) {
      throw new Error(
        `Configured output directory "${outRel}" was not produced by the build.`
      );
    }

    copyDirectoryRecursive(builtOutDir, artifactDir);
    const collected = collectDirectoryAssets(artifactDir);

    // Cache artifact by manifestHash for 1-click rollback
    const cachedDir = path.join(ARTIFACTS_DIR, collected.manifestHash);
    if (!fs.existsSync(cachedDir)) {
      copyDirectoryRecursive(artifactDir, cachedDir);
    }

    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "building",
      "success",
      `Artifact ready: ${collected.assets.length} files (${(collected.totalBytes / 1024).toFixed(1)} KB), manifest ${collected.manifestHash.slice(0, 12)}.`
    );

    // Clean up raw source repo right away; keep artifact until on-chain upload completes
    fs.rmSync(repoDir, { recursive: true, force: true });

    await flushLogBatch(deploymentId);
    await emitCallback(
      callbackBaseUrl,
      `/api/deployments/${deploymentId}/build-ready`,
      {
        commitSha,
        assetCount: collected.assets.length,
        totalBytes: collected.totalBytes,
        manifestHash: collected.manifestHash,
      }
    );
  } catch (err) {
    for (const file of envFilesCreated) {
      if (fs.existsSync(file)) fs.rmSync(file, { force: true });
    }
    const message = err instanceof Error ? err.message : String(err);
    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "building",
      "error",
      `Build failed: ${message}`,
      "failed"
    );
    await emitCallback(
      callbackBaseUrl,
      `/api/deployments/${deploymentId}/runner-events`,
      {
        phase: "building",
        level: "error",
        message,
        status: "failed",
        errorSummary: message,
      }
    );
  } finally {
    fs.rmSync(jobDir, { recursive: true, force: true });
  }
}

interface DeployJobInput {
  deploymentId: string;
  canisterId?: string;
  icHost: string;
  manifestHash?: string;
  callbackBaseUrl: string;
  cyclesQuoted?: string;
  subaccountHex?: string;
  expectedIcp?: string;
  simulateOnChain?: boolean;
}

function generateLocalCanisterId(seed: string): string {
  const hash = crypto.createHash("sha256").update(seed).digest("hex");
  const seg1 = hash.slice(0, 5);
  const seg2 = hash.slice(5, 10);
  return `${seg1}-${seg2}-aaaaa-aaaab-cai`;
}

async function executeDeployJob(input: DeployJobInput): Promise<void> {
  const { deploymentId, callbackBaseUrl } = input;
  const jobDir = path.join(WORK_DIR, deploymentId);
  const jobArtifactDir = path.join(jobDir, "artifact");
  const cachedArtifactDir = input.manifestHash
    ? path.join(ARTIFACTS_DIR, input.manifestHash)
    : "";

  const artifactDir = fs.existsSync(jobArtifactDir)
    ? jobArtifactDir
    : cachedArtifactDir && fs.existsSync(cachedArtifactDir)
      ? cachedArtifactDir
      : "";

  try {
    if (!artifactDir) {
      throw new Error(
        `Built artifact not found for deployment ${deploymentId} (manifest ${input.manifestHash ?? "none"})`
      );
    }

    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "provisioning_canister",
      "info",
      "Payment verified on ICP Ledger. Provisioning target ICP Asset Canister...",
      "provisioning_canister"
    );

    // ALWAYS deploy to real ICP Mainnet (--network ic) — never local preview
    {
      // REAL ICP MAINNET DEPLOYMENT (Cycles conversion + Asset Canister creation/upgrade + Asset Upload)
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "provisioning_canister",
        "info",
        "Checking operator Cycles Ledger balance on ICP Mainnet...",
        "provisioning_canister"
      );

      const balRes = await runProcess(
        "icp",
        ["cycles", "balance", "-n", "https://icp-api.io", "-k", "mainnet"],
        { cwd: WORK_DIR }
      );
      const rawCyclesMatch = balRes.stdout.match(/Balance:\s*([0-9_]+)\s*cycles/i);
      const currentCycles = rawCyclesMatch
        ? Number(rawCyclesMatch[1].replace(/_/g, ""))
        : 0;
      const currentTc = currentCycles / 1_000_000_000_000;
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "provisioning_canister",
        "info",
        `Current mainnet Cycles Ledger balance: ${currentTc.toFixed(3)} TC (${currentCycles.toLocaleString()} cycles)`
      );

      const isExistingCanister = Boolean(
        input.canisterId && !input.canisterId.endsWith("-aaaab-cai")
      );
      const minRequiredTc = isExistingCanister ? 0.35 : 1.25;

      // Convert ICP to Cycles if needed (fresh canister requires >= 1.25 TC; upgrade >= 0.35 TC)
      if (currentTc < minRequiredTc) {
        const mintNetworkArgs = ["-n", "https://icp-api.io", "-k", "mainnet"];
        if (input.subaccountHex) {
          const paidIcpNum = parseFloat(input.expectedIcp || "1.05");
          // Deduct 0.0002 ICP fee buffer so icp cycles mint never fails with InsufficientFunds
          const mintableIcp = Math.max(0.01, paidIcpNum - 0.0002).toFixed(4);
          await sendLog(
            callbackBaseUrl,
            deploymentId,
            "provisioning_canister",
            "info",
            `Converting ${mintableIcp} ICP from payment subaccount ${input.subaccountHex.slice(0, 12)}... to Cycles on ICP Mainnet...`
          );
          const subMint = await runProcess(
            "icp",
            [
              "cycles",
              "mint",
              "--icp",
              mintableIcp,
              "--from-subaccount",
              input.subaccountHex,
              ...mintNetworkArgs,
            ],
            {
              cwd: WORK_DIR,
              onLine: (line) => {
                void sendLog(callbackBaseUrl, deploymentId, "provisioning_canister", "info", line);
              },
            }
          );
          if (subMint.code !== 0) {
            throw new Error(
              `Cycles conversion from subaccount failed: ${subMint.stderr.trim() || subMint.stdout.trim()}`
            );
          }
        } else {
          const neededTc = Math.max(0.35, minRequiredTc + 0.05 - currentTc).toFixed(2);
          await sendLog(
            callbackBaseUrl,
            deploymentId,
            "provisioning_canister",
            "info",
            `Converting ICP to ${neededTc}t Cycles from operator balance on ICP Mainnet via icp cycles mint...`
          );
          const mainMint = await runProcess(
            "icp",
            ["cycles", "mint", "--cycles", `${neededTc}t`, ...mintNetworkArgs],
            {
              cwd: WORK_DIR,
              onLine: (line) => {
                void sendLog(callbackBaseUrl, deploymentId, "provisioning_canister", "info", line);
              },
            }
          );
          if (mainMint.code !== 0) {
            throw new Error(
              `Cycles conversion failed: ${mainMint.stderr.trim() || mainMint.stdout.trim()}`
            );
          }
        }
        await sendLog(
          callbackBaseUrl,
          deploymentId,
          "provisioning_canister",
          "success",
          "ICP converted to Cycles on ICP Mainnet!"
        );
      }

      // Prepare ephemeral dfx asset canister project pointing to built artifactDir
      const dfxDir = path.join(WORK_DIR, `mainnet-${deploymentId}`);
      fs.rmSync(dfxDir, { recursive: true, force: true });
      fs.mkdirSync(dfxDir, { recursive: true });
      const siteOutDir = path.join(dfxDir, "out");
      copyDirectoryRecursive(artifactDir, siteOutDir);

      // Ensure .ic-assets.json5 exists
      const collected = collectDirectoryAssets(siteOutDir);

      fs.writeFileSync(
        path.join(dfxDir, "dfx.json"),
        JSON.stringify(
          {
            canisters: {
              site: {
                type: "assets",
                source: ["out"],
              },
            },
            version: 1,
          },
          null,
          2
        ),
        "utf8"
      );

      // Reuse existing mainnet canister ID if project already has one
      if (input.canisterId && !input.canisterId.endsWith("-aaaab-cai")) {
        fs.writeFileSync(
          path.join(dfxDir, "canister_ids.json"),
          JSON.stringify({ site: { ic: input.canisterId } }, null, 2),
          "utf8"
        );
      }

      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "uploading_assets",
        "info",
        `Deploying ${collected.assets.length} assets (${(collected.totalBytes / (1024 * 1024)).toFixed(1)} MB) to ICP Mainnet Asset Canister...`,
        "uploading_assets"
      );

      const deployArgs = isExistingCanister
        ? ["deploy", "site", "--network", "ic", "--yes"]
        : ["deploy", "site", "--network", "ic", "--with-cycles", "1200000000000", "--yes"];

      const deployCmd = await runProcess("dfx", deployArgs, {
          cwd: dfxDir,
          onLine: (line, isErr) => {
            void sendLog(
              callbackBaseUrl,
              deploymentId,
              "uploading_assets",
              isErr ? "info" : "info",
              line
            );
          },
        }
      );

      if (deployCmd.code !== 0) {
        throw new Error(
          `ICP Mainnet deploy failed (exit ${deployCmd.code}): ${deployCmd.stderr.trim() || deployCmd.stdout.trim()}`
        );
      }

      const idRes = await runProcess("dfx", ["canister", "id", "site", "--network", "ic"], {
        cwd: dfxDir,
      });
      const mainnetCanisterId = idRes.stdout.trim();
      if (!mainnetCanisterId) {
        throw new Error("Could not read deployed mainnet canister ID");
      }

      const liveUrl = `https://${mainnetCanisterId}.icp0.io`;

      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "committing",
        "success",
        `Deployed 100% On-Chain to ICP Mainnet! Canister: ${mainnetCanisterId} — Live URL: ${liveUrl}`,
        "live"
      );

      await emitCallback(
        callbackBaseUrl,
        `/api/deployments/${deploymentId}/deploy-complete`,
        {
          canisterId: mainnetCanisterId,
          liveUrl,
          assetCount: collected.assets.length,
          totalBytes: collected.totalBytes,
          manifestHash: collected.manifestHash,
          cyclesFunded: input.cyclesQuoted ?? "1000000000000",
          network: "ic",
        }
      );

      fs.rmSync(dfxDir, { recursive: true, force: true });
      fs.rmSync(jobDir, { recursive: true, force: true });
      return;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "uploading_assets",
      "error",
      `On-chain deploy failed: ${message}`,
      "failed"
    );
    await emitCallback(
      callbackBaseUrl,
      `/api/deployments/${deploymentId}/runner-events`,
      {
        phase: "uploading_assets",
        level: "error",
        message,
        status: "failed",
        errorSummary: message,
      }
    );
  }
}

function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk: Buffer) => {
      raw += chunk.toString("utf8");
    });
    req.on("end", () => {
      try {
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch {
        reject(new Error("Invalid JSON request body"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  data: unknown
): void {
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  const method = req.method ?? "GET";
  const parsedUrl = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  const pathname = parsedUrl.pathname;

  if (method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  try {
    if (method === "GET" && pathname === "/health") {
      sendJson(res, 200, {
        ok: true,
        service: "falconcloud-runner",
        workDir: WORK_DIR,
        uptimeSec: Math.round(process.uptime()),
        githubConnected: isGithubCliOrEnvConnected(),
      });
      return;
    }

    if (method === "GET" && pathname === "/cycles/balance") {
      try {
        const balRes = await runProcess(
          "icp",
          ["cycles", "balance", "-n", "https://icp-api.io", "-k", "mainnet"],
          { cwd: WORK_DIR }
        );
        const match = balRes.stdout.match(/Balance:\s*([0-9_]+)\s*cycles/i);
        const rawCycles = match ? match[1].replace(/_/g, "") : "0";
        const tCycles = (Number(rawCycles) / 1_000_000_000_000).toFixed(2);
        sendJson(res, 200, { ok: true, cyclesBalance: rawCycles, tCycles });
      } catch (err) {
        sendJson(res, 200, {
          ok: false,
          cyclesBalance: "0",
          tCycles: null,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (method === "POST" && pathname === "/github/repos") {
      const body = await readJsonBody<{ githubToken?: string }>(req);
      const result = await handleGithubRepos(body);
      sendJson(res, 200, result);
      return;
    }

    if (method === "POST" && pathname === "/github/inspect") {
      const body = await readJsonBody<{
        repoUrl?: string;
        branch?: string;
        githubToken?: string;
      }>(req);
      const result = await handleGithubInspect(body);
      sendJson(res, 200, result);
      return;
    }

    if (method === "POST" && pathname === "/detect") {
      const body = await readJsonBody<{
        repoUrl?: string;
        branch?: string;
        rootDir?: string;
        githubToken?: string;
      }>(req);
      const result = await handleDetect(body);
      sendJson(res, 200, result);
      return;
    }

    if (method === "POST" && pathname === "/build") {
      const body = await readJsonBody<BuildJobInput>(req);
      if (!body.deploymentId || !body.repoUrl || !body.callbackBaseUrl) {
        sendJson(res, 400, {
          ok: false,
          error: "deploymentId, repoUrl, and callbackBaseUrl are required",
        });
        return;
      }
      sendJson(res, 202, { ok: true, deploymentId: body.deploymentId });
      void executeBuildJob(body);
      return;
    }

    if (method === "POST" && pathname === "/deploy") {
      const body = await readJsonBody<DeployJobInput>(req);
      if (!body.deploymentId || !body.callbackBaseUrl) {
        sendJson(res, 400, {
          ok: false,
          error: "deploymentId and callbackBaseUrl are required",
        });
        return;
      }
      sendJson(res, 202, { ok: true, deploymentId: body.deploymentId });
      void executeDeployJob(body);
      return;
    }

    if (method === "POST" && pathname === "/domains/manage") {
      const body = await readJsonBody<{
        action: "sync_well_known" | "check_dns" | "validate" | "register" | "status";
        hostname: string;
        canisterId?: string;
        domains?: string[];
        network?: string;
      }>(req);

      if (!body.action || !body.hostname) {
        sendJson(res, 400, {
          ok: false,
          error: "action and hostname are required",
        });
        return;
      }

      const hostname = body.hostname.trim().toLowerCase();
      const canisterId = body.canisterId?.trim() || "";
      const netArgs =
        body.network === "local"
          ? ["-n", "http://127.0.0.1:8000", "-k", "fetch"]
          : ["-n", "https://icp-api.io", "-k", "mainnet"];

      if (body.action === "sync_well_known") {
        if (!canisterId || canisterId.endsWith("-aaaab-cai")) {
          sendJson(res, 400, {
            ok: false,
            error: "Deploy to a real ICP Mainnet canister before syncing .well-known files.",
          });
          return;
        }
        const domainList = Array.from(
          new Set(
            (body.domains && body.domains.length > 0 ? body.domains : [hostname])
              .map((d) => d.trim().toLowerCase())
              .filter(Boolean)
          )
        );
        const icDomainsText = `${domainList.join("\n")}\n`;
        const iiAltOriginsText = `${JSON.stringify(
          { alternativeOrigins: domainList.map((d) => `https://${d}`) },
          null,
          2
        )}\n`;

        const storeFile = async (key: string, contentType: string, content: string) => {
          const buf = Buffer.from(content, "utf8");
          const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
          const hexBytes = Array.from(buf)
            .map((b) => `\\${b.toString(16).padStart(2, "0")}`)
            .join("");
          const shaHexBytes = Array.from(Buffer.from(sha256, "hex"))
            .map((b) => `\\${b.toString(16).padStart(2, "0")}`)
            .join("");
          const candidArg = `(record { key = "${key}"; content_type = "${contentType}"; content_encoding = "identity"; content = blob "${hexBytes}"; sha256 = opt blob "${shaHexBytes}" })`;
          const resCmd = await runProcess(
            "icp",
            ["canister", "call", canisterId, "store", candidArg, ...netArgs],
            { cwd: WORK_DIR }
          );
          if (resCmd.code !== 0) {
            throw new Error(
              `icp canister call store failed for ${key}: ${resCmd.stderr || resCmd.stdout}`
            );
          }
        };

        await storeFile("/.well-known/ic-domains", "text/plain", icDomainsText);
        await storeFile(
          "/.well-known/ii-alternative-origins",
          "application/json",
          iiAltOriginsText
        );

        sendJson(res, 200, {
          ok: true,
          canisterId,
          domains: domainList,
          icDomainsUrl: `https://${canisterId}.icp0.io/.well-known/ic-domains`,
          iiAltOriginsUrl: `https://${canisterId}.icp0.io/.well-known/ii-alternative-origins`,
        });
        return;
      }

      if (body.action === "check_dns") {
        const resolver = new dns.promises.Resolver();
        resolver.setServers(["8.8.8.8", "1.1.1.1"]);
        let txtValues: string[] = [];
        let acmeCnames: string[] = [];
        let routeCnames: string[] = [];
        let routeA: string[] = [];

        try {
          const txts = await resolver.resolveTxt(`_canister-id.${hostname}`);
          txtValues = txts.map((parts) => parts.join("")).filter(Boolean);
        } catch {
          txtValues = [];
        }
        try {
          acmeCnames = await resolver.resolveCname(`_acme-challenge.${hostname}`);
        } catch {
          acmeCnames = [];
        }
        try {
          routeCnames = await resolver.resolveCname(hostname);
        } catch {
          routeCnames = [];
        }
        try {
          routeA = await resolver.resolve4(hostname);
        } catch {
          routeA = [];
        }

        let wellKnownIcDomainsOk = false;
        let wellKnownBody = "";
        if (canisterId && !canisterId.endsWith("-aaaab-cai")) {
          try {
            const wkRes = await fetch(
              `https://${canisterId}.icp0.io/.well-known/ic-domains`,
              { signal: AbortSignal.timeout(5000) }
            );
            if (wkRes.ok) {
              wellKnownBody = await wkRes.text();
              wellKnownIcDomainsOk = wellKnownBody
                .split(/\r?\n/)
                .map((l) => l.trim().toLowerCase())
                .includes(hostname);
            }
          } catch {
            wellKnownIcDomainsOk = false;
          }
        }

        const txtValid = canisterId
          ? txtValues.some((v) => v.trim() === canisterId)
          : txtValues.length > 0;
        const acmeExpected = `_acme-challenge.${hostname}.icp2.io`;
        const acmeValid = acmeCnames.some(
          (c) => c.toLowerCase().replace(/\.$/, "") === acmeExpected
        );
        const cnameExpected = `${hostname}.icp1.io`;
        const routingValid =
          routeCnames.some(
            (c) => c.toLowerCase().replace(/\.$/, "") === cnameExpected
          ) ||
          routeA.some((ip) => ip === "208.115.197.139" || ip === "154.45.251.219");

        sendJson(res, 200, {
          ok: true,
          hostname,
          checks: {
            txtCanisterId: { ok: txtValid, found: txtValues, expected: canisterId || "<canister-id>" },
            cnameAcme: { ok: acmeValid, found: acmeCnames, expected: acmeExpected },
            routing: {
              ok: routingValid,
              cnames: routeCnames,
              aRecords: routeA,
              expected: `${cnameExpected} (or A 208.115.197.139 / 154.45.251.219)`,
            },
            wellKnownIcDomains: { ok: wellKnownIcDomainsOk, body: wellKnownBody },
          },
          allReady: txtValid && acmeValid && routingValid && wellKnownIcDomainsOk,
        });
        return;
      }

      if (body.action === "validate") {
        const apiRes = await fetch(
          `https://icp.net/custom-domains/v1/${encodeURIComponent(hostname)}/validate`,
          { signal: AbortSignal.timeout(10000) }
        );
        const data = (await apiRes.json().catch(() => ({}))) as Record<string, unknown>;
        sendJson(res, apiRes.ok ? 200 : apiRes.status, {
          ok: apiRes.ok && data.status === "success",
          boundaryResponse: data,
        });
        return;
      }

      if (body.action === "register") {
        const apiRes = await fetch(
          `https://icp.net/custom-domains/v1/${encodeURIComponent(hostname)}`,
          {
            method: "POST",
            signal: AbortSignal.timeout(10000),
          }
        );
        const data = (await apiRes.json().catch(() => ({}))) as Record<string, unknown>;
        if (apiRes.status === 409) {
          const stRes = await fetch(
            `https://icp.net/custom-domains/v1/${encodeURIComponent(hostname)}`,
            { signal: AbortSignal.timeout(10000) }
          );
          const stData = (await stRes.json().catch(() => ({}))) as {
            status?: string;
            data?: { registration_status?: string };
          };
          if (stRes.ok && stData.data?.registration_status === "registered") {
            sendJson(res, 200, {
              ok: true,
              alreadyRegistered: true,
              boundaryResponse: {
                status: "success",
                message: "SSL certificate already issued and active on IC Boundary Node.",
                data: stData.data,
              },
            });
            return;
          }
        }
        if (!apiRes.ok && typeof data.errors === "string" && data.errors) {
          data.message = `${String(data.message ?? "Registration failed")}: ${data.errors}`;
        }
        sendJson(res, apiRes.ok ? 200 : apiRes.status, {
          ok: apiRes.ok && data.status === "success",
          boundaryResponse: data,
        });
        return;
      }

      if (body.action === "status") {
        const apiRes = await fetch(
          `https://icp.net/custom-domains/v1/${encodeURIComponent(hostname)}`,
          { signal: AbortSignal.timeout(10000) }
        );
        const data = (await apiRes.json().catch(() => ({}))) as Record<string, unknown>;
        sendJson(res, apiRes.ok ? 200 : apiRes.status, {
          ok: apiRes.ok && data.status === "success",
          boundaryResponse: data,
        });
        return;
      }
    }

    if (method === "POST" && pathname === "/canister/manage") {
      const body = await readJsonBody<{
        action:
          | "status"
          | "stop"
          | "start"
          | "topup"
          | "delete"
          | "add_controller"
          | "remove_controller"
          | "logs"
          | "snapshot_list"
          | "snapshot_create"
          | "snapshot_restore"
          | "snapshot_delete";
        canisterId: string;
        network?: string;
        cyclesAmount?: string;
        controllerPrincipal?: string;
        snapshotId?: string;
      }>(req);

      if (!body.action || !body.canisterId) {
        sendJson(res, 400, {
          ok: false,
          error: "action and canisterId are required",
        });
        return;
      }

      const netArgs =
        body.network === "local"
          ? ["-n", "http://127.0.0.1:8000", "-k", "fetch"]
          : ["-n", "https://icp0.io", "-k", "mainnet"];
      const canisterId = body.canisterId.trim();

      const parseStatusOutput = (raw: string) => {
        try {
          const parsed = JSON.parse(raw) as {
            status?: string;
            cycles?: string | number;
            memory_size?: string | number;
            module_hash?: string;
            settings?: { controllers?: string[] };
            controllers?: string[];
          };
          return {
            status: parsed.status ?? "Unknown",
            cyclesBalance:
              parsed.cycles !== undefined
                ? String(parsed.cycles).replace(/[^0-9]/g, "")
                : null,
            memorySize:
              parsed.memory_size !== undefined
                ? `${parsed.memory_size} bytes`
                : null,
            moduleHash: parsed.module_hash ?? null,
            controllers:
              parsed.controllers ?? parsed.settings?.controllers ?? [],
          };
        } catch {
          const statusMatch = raw.match(/Status:\s*(\w+)/i);
          const balanceMatch = raw.match(/(?:Balance|Cycles):\s*([0-9_]+)/i);
          const memMatch = raw.match(/Memory Size:\s*([^\n\r]+)/i);
          const modMatch = raw.match(/Module hash:\s*([0-9a-fx]+)/i);
          const ctrlMatch = raw.match(/Controllers?:\s*([^\n\r]+)/i);
          const cyclesRaw = balanceMatch
            ? balanceMatch[1].replace(/_/g, "")
            : null;
          const controllers = ctrlMatch
            ? ctrlMatch[1]
                .trim()
                .split(/[\s,]+/)
                .filter((s) => s.includes("-"))
            : [];
          return {
            status: statusMatch ? statusMatch[1] : "Unknown",
            cyclesBalance: cyclesRaw,
            memorySize: memMatch ? memMatch[1].trim() : null,
            moduleHash: modMatch ? modMatch[1].trim() : null,
            controllers,
          };
        }
      };

      const fetchStatus = async () => {
        const st = await runProcess(
          "icp",
          ["canister", "status", canisterId, ...netArgs, "--json"],
          { cwd: WORK_DIR }
        );
        if (st.code !== 0) {
          throw new Error(
            st.stderr.trim() ||
              st.stdout.trim() ||
              "Failed to fetch canister status via icp-cli"
          );
        }
        const combined = `${st.stdout}\n${st.stderr}`.trim();
        return { raw: combined, ...parseStatusOutput(st.stdout.trim() || combined) };
      };

      if (body.action === "status") {
        const info = await fetchStatus();
        sendJson(res, 200, { ok: true, action: "status", canisterId, ...info });
        return;
      }

      if (body.action === "stop") {
        const resStop = await runProcess(
          "icp",
          ["canister", "stop", canisterId, ...netArgs],
          { cwd: WORK_DIR }
        );
        if (resStop.code !== 0) {
          throw new Error(
            resStop.stderr.trim() ||
              resStop.stdout.trim() ||
              "Failed to stop canister via icp-cli"
          );
        }
        const info = await fetchStatus();
        sendJson(res, 200, { ok: true, action: "stop", canisterId, ...info });
        return;
      }

      if (body.action === "start") {
        const resStart = await runProcess(
          "icp",
          ["canister", "start", canisterId, ...netArgs],
          { cwd: WORK_DIR }
        );
        if (resStart.code !== 0) {
          throw new Error(
            resStart.stderr.trim() ||
              resStart.stdout.trim() ||
              "Failed to start canister via icp-cli"
          );
        }
        const info = await fetchStatus();
        sendJson(res, 200, { ok: true, action: "start", canisterId, ...info });
        return;
      }

      if (body.action === "topup") {
        const amount = (body.cyclesAmount || "1000000000000").replace(/_/g, "");
        if (!/^\d+$/.test(amount) || BigInt(amount) <= 0n) {
          sendJson(res, 400, { ok: false, error: "Invalid cyclesAmount" });
          return;
        }
        const resTop = await runProcess(
          "icp",
          ["canister", "top-up", "--amount", amount, canisterId, ...netArgs],
          { cwd: WORK_DIR }
        );
        if (resTop.code !== 0) {
          throw new Error(
            resTop.stderr.trim() ||
              resTop.stdout.trim() ||
              "Failed to top up cycles via icp-cli"
          );
        }
        const info = await fetchStatus();
        sendJson(res, 200, { ok: true, action: "topup", canisterId, ...info });
        return;
      }

      if (body.action === "delete") {
        let reclaimedCycles: string | null = null;
        try {
          const pre = await fetchStatus();
          reclaimedCycles = pre.cyclesBalance;
        } catch {
          // ignore pre-check errors if already stopped/unreachable
        }
        // Stop canister first, then delete via icp-cli (automatically recovers liquid cycles to cycles-ledger)
        await runProcess(
          "icp",
          ["canister", "stop", canisterId, ...netArgs],
          { cwd: WORK_DIR }
        );
        const resDel = await runProcess(
          "icp",
          ["canister", "delete", canisterId, ...netArgs],
          { cwd: WORK_DIR }
        );
        if (resDel.code !== 0) {
          throw new Error(
            resDel.stderr.trim() ||
              resDel.stdout.trim() ||
              "Failed to delete canister via icp-cli"
          );
        }
        const localPreview = path.join(PREVIEW_DIR, canisterId);
        if (fs.existsSync(localPreview)) {
          fs.rmSync(localPreview, { recursive: true, force: true });
        }
        sendJson(res, 200, {
          ok: true,
          action: "delete",
          canisterId,
          status: "Deleted",
          reclaimedCycles,
          cyclesBalance: "0",
          raw: `${resDel.stdout}\n${resDel.stderr}`.trim(),
        });
        return;
      }

      if (body.action === "add_controller" || body.action === "remove_controller") {
        const principal = body.controllerPrincipal?.trim();
        if (!principal) {
          sendJson(res, 400, { ok: false, error: "controllerPrincipal is required" });
          return;
        }
        const flag =
          body.action === "add_controller"
            ? "--add-controller"
            : "--remove-controller";
        const resCtrl = await runProcess(
          "icp",
          ["canister", "settings", "update", canisterId, flag, principal, "-f", ...netArgs],
          { cwd: WORK_DIR }
        );
        if (resCtrl.code !== 0) {
          throw new Error(
            resCtrl.stderr.trim() ||
              resCtrl.stdout.trim() ||
              `Failed to ${body.action} via icp-cli`
          );
        }
        const info = await fetchStatus();
        sendJson(res, 200, { ok: true, action: body.action, canisterId, ...info });
        return;
      }

      if (body.action === "logs") {
        const resLogs = await runProcess(
          "icp",
          ["canister", "logs", canisterId, ...netArgs],
          { cwd: WORK_DIR }
        );
        if (resLogs.code !== 0) {
          throw new Error(
            resLogs.stderr.trim() ||
              resLogs.stdout.trim() ||
              "Failed to fetch canister logs"
          );
        }
        sendJson(res, 200, {
          ok: true,
          action: "logs",
          canisterId,
          logs: resLogs.stdout.trim() || "(no canister logs)",
        });
        return;
      }

      if (body.action === "snapshot_list") {
        const resSnap = await runProcess(
          "icp",
          ["canister", "snapshot", "list", canisterId, ...netArgs],
          { cwd: WORK_DIR }
        );
        if (resSnap.code !== 0) {
          throw new Error(
            resSnap.stderr.trim() ||
              resSnap.stdout.trim() ||
              "Failed to list snapshots"
          );
        }
        const snapshots: Array<{ id: string; raw: string }> = [];
        for (const line of resSnap.stdout.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith("─") || trimmed.toLowerCase().startsWith("id")) continue;
          const idMatch = trimmed.match(/([0-9a-fA-F-]{8,})/);
          if (idMatch) {
            snapshots.push({ id: idMatch[1], raw: trimmed });
          }
        }
        sendJson(res, 200, {
          ok: true,
          action: "snapshot_list",
          canisterId,
          snapshots,
          raw: resSnap.stdout.trim(),
        });
        return;
      }

      if (body.action === "snapshot_create") {
        const resSnap = await runProcess(
          "icp",
          ["canister", "snapshot", "create", canisterId, ...netArgs],
          { cwd: WORK_DIR }
        );
        if (resSnap.code !== 0) {
          throw new Error(
            resSnap.stderr.trim() ||
              resSnap.stdout.trim() ||
              "Failed to create snapshot"
          );
        }
        sendJson(res, 200, {
          ok: true,
          action: "snapshot_create",
          canisterId,
          raw: `${resSnap.stdout}\n${resSnap.stderr}`.trim(),
        });
        return;
      }

      if (body.action === "snapshot_restore" || body.action === "snapshot_delete") {
        const snapId = body.snapshotId?.trim();
        if (!snapId) {
          sendJson(res, 400, { ok: false, error: "snapshotId is required" });
          return;
        }
        const subCmd = body.action === "snapshot_restore" ? "restore" : "delete";
        const resSnap = await runProcess(
          "icp",
          ["canister", "snapshot", subCmd, canisterId, snapId, ...netArgs],
          { cwd: WORK_DIR }
        );
        if (resSnap.code !== 0) {
          throw new Error(
            resSnap.stderr.trim() ||
              resSnap.stdout.trim() ||
              `Failed to ${subCmd} snapshot`
          );
        }
        sendJson(res, 200, {
          ok: true,
          action: body.action,
          canisterId,
          raw: `${resSnap.stdout}\n${resSnap.stderr}`.trim(),
        });
        return;
      }

      sendJson(res, 400, { ok: false, error: `Unsupported action: ${body.action}` });
      return;
    }

    if (method === "GET" && pathname.startsWith("/events/")) {
      const deploymentId = pathname.slice("/events/".length);
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "Access-Control-Allow-Origin": "*",
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ deploymentId })}\n\n`);

      const listener = (evt: LogEvent) => {
        res.write(`event: log\ndata: ${JSON.stringify(evt)}\n\n`);
      };
      logBus.on(`log:${deploymentId}`, listener);

      const keepAlive = setInterval(() => {
        res.write(": ping\n\n");
      }, 15000);

      req.on("close", () => {
        clearInterval(keepAlive);
        logBus.off(`log:${deploymentId}`, listener);
      });
      return;
    }

    if (method === "GET" && pathname.startsWith("/preview/")) {
      const rest = pathname.slice("/preview/".length);
      const slashIdx = rest.indexOf("/");
      const canisterId = slashIdx === -1 ? rest : rest.slice(0, slashIdx);
      const fileRel = slashIdx === -1 ? "index.html" : rest.slice(slashIdx + 1) || "index.html";
      const safeRel = path.normalize(fileRel).replace(/^(\.\.(\/|\\|$))+/, "");
      const baseDir = path.join(PREVIEW_DIR, canisterId);
      let filePath = path.join(baseDir, safeRel);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, "index.html");
      }
      if (!fs.existsSync(filePath)) {
        const spaFallback = path.join(baseDir, "index.html");
        if (fs.existsSync(spaFallback)) {
          filePath = spaFallback;
        } else {
          sendJson(res, 404, { ok: false, error: "Asset not found in preview canister" });
          return;
        }
      }
      const content = fs.readFileSync(filePath);
      res.writeHead(200, {
        "Content-Type": guessContentType(filePath),
        "X-FalconCloud-Canister": canisterId,
      });
      res.end(content);
      return;
    }

    // Serve root-relative assets (/_next/*, /images/*, etc.) for local preview via Referer header
    if (method === "GET" && req.headers.referer && req.headers.referer.includes("/preview/")) {
      const refMatch = req.headers.referer.match(/\/preview\/([^/?#]+)/);
      if (refMatch) {
        const canisterId = refMatch[1];
        const safeRel = path.normalize(pathname.replace(/^\/+/, "")).replace(/^(\.\.(\/|\\|$))+/, "");
        const candidate = path.join(PREVIEW_DIR, canisterId, safeRel);
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          res.writeHead(200, {
            "Content-Type": guessContentType(candidate),
            "X-FalconCloud-Canister": canisterId,
          });
          res.end(fs.readFileSync(candidate));
          return;
        }
      }
    }

    sendJson(res, 404, { ok: false, error: "Not found" });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    sendJson(res, 400, { ok: false, error: message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[falconcloud-runner] listening on http://${HOST}:${PORT}`);
  console.log(`[falconcloud-runner] workspace directory: ${WORK_DIR}`);
});
