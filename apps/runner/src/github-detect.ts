import {
  FRAMEWORKS,
  getBuildCmd,
  getInstallCmd,
  type PackageManagerType,
} from "@falconcloud/stack-detector";

function detectPmFromFiles(targetFiles: Set<string>, rootFiles: Set<string>): PackageManagerType {
  const has = (f: string) => targetFiles.has(f) || rootFiles.has(f);
  if (has("pnpm-lock.yaml")) return "pnpm";
  if (has("yarn.lock")) return "yarn";
  if (has("bun.lock") || has("bun.lockb")) return "bun";
  if (has("package-lock.json") || targetFiles.has("package.json")) return "npm";
  return "none";
}

export async function detectStackFromGithubFiles(opts: {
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

export async function detectMotokoBackendFromGithub(opts: {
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
