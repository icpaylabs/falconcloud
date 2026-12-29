import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const mode = process.argv[2] === "start" ? "start" : "dev";
const rootDir = process.cwd();

function runSync(cmd, args) {
  const res = spawnSync(cmd, args, {
    cwd: rootDir,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

// 1. Auto-install dependencies if node_modules is missing (e.g. fresh git clone)
if (!fs.existsSync(path.join(rootDir, "node_modules"))) {
  console.log("[falconcloud] node_modules not found — running npm install...");
  runSync("npm", ["install"]);
}

// 2. Ensure internal workspace packages are compiled to dist/
const requiredDists = [
  "packages/db/dist/index.js",
  "packages/stack-detector/dist/index.js",
  "packages/icp-deployer/dist/index.js",
];
if (requiredDists.some((rel) => !fs.existsSync(path.join(rootDir, rel)))) {
  console.log("[falconcloud] Building internal packages (@falconcloud/db, stack-detector, icp-deployer)...");
  runSync("npm", ["run", "build:packages"]);
}

// 3. For production start, ensure apps/web and apps/runner are built
if (
  mode === "start" &&
  (!fs.existsSync(path.join(rootDir, "apps/web/.next")) ||
    !fs.existsSync(path.join(rootDir, "apps/runner/dist/index.js")))
) {
  console.log("[falconcloud] Production build not found — running npm run build...");
  runSync("npm", ["run", "build"]);
}

// 4. Launch web + runner concurrently
const procs = [
  { name: "web", color: "\x1b[36m", args: ["run", mode, "--workspace=@falconcloud/web"] },
  { name: "runner", color: "\x1b[35m", args: ["run", mode, "--workspace=@falconcloud/runner"] },
];

const children = procs.map(({ name, color, args }) => {
  const child = spawn("npm", args, {
    cwd: rootDir,
    stdio: ["inherit", "pipe", "pipe"],
    shell: process.platform === "win32",
  });
  const prefix = `${color}[${name}]\x1b[0m `;
  child.stdout?.on("data", (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line) process.stdout.write(`${prefix}${line}\n`);
    }
  });
  child.stderr?.on("data", (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line) process.stderr.write(`${prefix}${line}\n`);
    }
  });
  child.on("exit", (code) => {
    if (code && code !== 0) {
      shutdown(code);
    }
  });
  return child;
});

function shutdown(exitCode = 0) {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exit(exitCode);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
