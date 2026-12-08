import fs from "node:fs";
import path from "node:path";

export type FrameworkType =
  | "nextjs"
  | "vite"
  | "astro"
  | "cra"
  | "static"
  | "unknown";

export type PackageManagerType = "pnpm" | "yarn" | "bun" | "npm" | "none";

export interface StackWarning {
  code: string;
  severity: "error" | "warning" | "info";
  title: string;
  message: string;
  file?: string;
}

export interface StackDetectionResult {
  framework: FrameworkType;
  frameworkLabel: string;
  packageManager: PackageManagerType;
  nodeVersion: string | null;
  installCmd: string;
  buildCmd: string;
  outputDir: string;
  isStaticCompatible: boolean;
  hasNextStaticExport: boolean | null;
  hasApiRoutes: boolean;
  hasServerActions: boolean;
  warnings: StackWarning[];
}

interface PackageJsonShape {
  name?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  engines?: {
    node?: string;
  };
}

const NEXT_CONFIG_CANDIDATES = [
  "next.config.ts",
  "next.config.mjs",
  "next.config.js",
  "next.config.cjs",
];

function detectPackageManager(projectDir: string): PackageManagerType {
  if (fs.existsSync(path.join(projectDir, "pnpm-lock.yaml"))) return "pnpm";
  if (fs.existsSync(path.join(projectDir, "yarn.lock"))) return "yarn";
  if (
    fs.existsSync(path.join(projectDir, "bun.lock")) ||
    fs.existsSync(path.join(projectDir, "bun.lockb"))
  ) {
    return "bun";
  }
  if (fs.existsSync(path.join(projectDir, "package-lock.json"))) return "npm";
  if (fs.existsSync(path.join(projectDir, "package.json"))) return "npm";
  return "none";
}

function getInstallCmd(pm: PackageManagerType): string {
  switch (pm) {
    case "pnpm":
      return "pnpm install --frozen-lockfile";
    case "yarn":
      return "yarn install --frozen-lockfile";
    case "bun":
      return "bun install --frozen-lockfile";
    case "npm":
      return "npm install";
    case "none":
      return "";
  }
}

function getBuildCmd(pm: PackageManagerType, hasBuildScript: boolean): string {
  if (!hasBuildScript || pm === "none") return "";
  switch (pm) {
    case "pnpm":
      return "pnpm run build";
    case "yarn":
      return "yarn build";
    case "bun":
      return "bun run build";
    case "npm":
      return "npm run build";
  }
}

function scanDirectoryForFiles(
  dir: string,
  predicate: (filePath: string) => boolean,
  maxDepth = 5,
  currentDepth = 0
): string[] {
  if (currentDepth > maxDepth || !fs.existsSync(dir)) return [];
  const results: string[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    if (
      entry.name === "node_modules" ||
      entry.name === ".next" ||
      entry.name === ".git" ||
      entry.name === "dist" ||
      entry.name === "out"
    ) {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(
        ...scanDirectoryForFiles(fullPath, predicate, maxDepth, currentDepth + 1)
      );
    } else if (entry.isFile() && predicate(fullPath)) {
      results.push(fullPath);
    }
  }
  return results;
}

function checkNextStaticExport(projectDir: string): {
  hasStaticExport: boolean;
  configFile: string | null;
} {
  for (const candidate of NEXT_CONFIG_CANDIDATES) {
    const fullPath = path.join(projectDir, candidate);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, "utf8");
      const hasExport = /output\s*:\s*["'`]export["'`]/.test(content);
      return { hasStaticExport: hasExport, configFile: candidate };
    }
  }
  return { hasStaticExport: false, configFile: null };
}

function detectNextApiRoutes(projectDir: string): string[] {
  const apiDirs = [
    path.join(projectDir, "app", "api"),
    path.join(projectDir, "src", "app", "api"),
    path.join(projectDir, "pages", "api"),
    path.join(projectDir, "src", "pages", "api"),
  ];
  const found: string[] = [];
  for (const dir of apiDirs) {
    if (fs.existsSync(dir)) {
      const files = scanDirectoryForFiles(dir, (fp) =>
        /\.(ts|tsx|js|jsx|mjs)$/.test(fp)
      );
      found.push(...files.map((fp) => path.relative(projectDir, fp)));
    }
  }
  return found;
}

function detectServerActions(projectDir: string): string[] {
  const sourceDirs = [
    path.join(projectDir, "app"),
    path.join(projectDir, "src"),
  ];
  const filesWithServerDirective: string[] = [];
  for (const dir of sourceDirs) {
    if (!fs.existsSync(dir)) continue;
    const files = scanDirectoryForFiles(dir, (fp) =>
      /\.(ts|tsx|js|jsx)$/.test(fp)
    );
    for (const file of files) {
      try {
        const content = fs.readFileSync(file, "utf8");
        if (/^\s*["']use server["']\s*;?/m.test(content)) {
          filesWithServerDirective.push(path.relative(projectDir, file));
        }
      } catch {
        // ignore unreadable files
      }
    }
  }
  return filesWithServerDirective;
}

export function detectStack(projectDir: string): StackDetectionResult {
  const warnings: StackWarning[] = [];
  const pkgPath = path.join(projectDir, "package.json");
  const pm = detectPackageManager(projectDir);

  if (!fs.existsSync(pkgPath)) {
    const hasIndexHtml = fs.existsSync(path.join(projectDir, "index.html"));
    if (hasIndexHtml) {
      return {
        framework: "static",
        frameworkLabel: "Static HTML",
        packageManager: "none",
        nodeVersion: null,
        installCmd: "",
        buildCmd: "",
        outputDir: ".",
        isStaticCompatible: true,
        hasNextStaticExport: null,
        hasApiRoutes: false,
        hasServerActions: false,
        warnings,
      };
    }

    warnings.push({
      code: "NO_PACKAGE_JSON",
      severity: "warning",
      title: "No package.json or index.html found",
      message:
        "Could not detect a JavaScript framework or static index.html in the selected root directory.",
    });

    return {
      framework: "unknown",
      frameworkLabel: "Unknown",
      packageManager: "none",
      nodeVersion: null,
      installCmd: "",
      buildCmd: "",
      outputDir: ".",
      isStaticCompatible: false,
      hasNextStaticExport: null,
      hasApiRoutes: false,
      hasServerActions: false,
      warnings,
    };
  }

  let pkg: PackageJsonShape = {};
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as PackageJsonShape;
  } catch {
    warnings.push({
      code: "INVALID_PACKAGE_JSON",
      severity: "error",
      title: "Invalid package.json",
      message: "Failed to parse package.json as valid JSON.",
    });
  }

  const allDeps = {
    ...(pkg.dependencies ?? {}),
    ...(pkg.devDependencies ?? {}),
  };
  const hasBuildScript = Boolean(pkg.scripts?.build);
  const nodeVersion = pkg.engines?.node ?? null;
  const installCmd = getInstallCmd(pm);
  const buildCmd = getBuildCmd(pm, hasBuildScript);

  // 1. Next.js
  if ("next" in allDeps) {
    const { hasStaticExport, configFile } = checkNextStaticExport(projectDir);
    const apiRoutes = detectNextApiRoutes(projectDir);
    const serverActions = detectServerActions(projectDir);

    if (!hasStaticExport) {
      warnings.push({
        code: "NEXT_MISSING_STATIC_EXPORT",
        severity: "error",
        title: 'Next.js missing output: "export"',
        message:
          'ICP Asset Canisters serve static files. Add `output: "export"` to next.config.ts (or next.config.mjs) so Next.js emits a static `out/` directory.',
        file: configFile ?? "next.config.mjs",
      });
    }

    if (apiRoutes.length > 0) {
      warnings.push({
        code: "NEXT_API_ROUTES_DETECTED",
        severity: "warning",
        title: "Next.js API routes detected",
        message: `Found ${apiRoutes.length} API route file(s) (e.g. ${apiRoutes[0]}). Dynamic server API routes do not run on an ICP Asset Canister.`,
        file: apiRoutes[0],
      });
    }

    if (serverActions.length > 0) {
      warnings.push({
        code: "NEXT_SERVER_ACTIONS_DETECTED",
        severity: "warning",
        title: 'Next.js "use server" actions detected',
        message: `Found ${serverActions.length} file(s) using "use server" (e.g. ${serverActions[0]}). Server Actions are incompatible with static export.`,
        file: serverActions[0],
      });
    }

    const isStaticCompatible =
      hasStaticExport && apiRoutes.length === 0 && serverActions.length === 0;

    return {
      framework: "nextjs",
      frameworkLabel: "Next.js",
      packageManager: pm,
      nodeVersion,
      installCmd,
      buildCmd: buildCmd || `${pm === "npm" ? "npm run" : pm} build`,
      outputDir: "out",
      isStaticCompatible,
      hasNextStaticExport: hasStaticExport,
      hasApiRoutes: apiRoutes.length > 0,
      hasServerActions: serverActions.length > 0,
      warnings,
    };
  }

  // 2. Astro
  if ("astro" in allDeps) {
    return {
      framework: "astro",
      frameworkLabel: "Astro",
      packageManager: pm,
      nodeVersion,
      installCmd,
      buildCmd: buildCmd || `${pm === "npm" ? "npm run" : pm} build`,
      outputDir: "dist",
      isStaticCompatible: true,
      hasNextStaticExport: null,
      hasApiRoutes: false,
      hasServerActions: false,
      warnings,
    };
  }

  // 3. Vite
  if ("vite" in allDeps) {
    return {
      framework: "vite",
      frameworkLabel: "Vite",
      packageManager: pm,
      nodeVersion,
      installCmd,
      buildCmd: buildCmd || `${pm === "npm" ? "npm run" : pm} build`,
      outputDir: "dist",
      isStaticCompatible: true,
      hasNextStaticExport: null,
      hasApiRoutes: false,
      hasServerActions: false,
      warnings,
    };
  }

  // 4. Create React App
  if ("react-scripts" in allDeps) {
    return {
      framework: "cra",
      frameworkLabel: "Create React App",
      packageManager: pm,
      nodeVersion,
      installCmd,
      buildCmd: buildCmd || `${pm === "npm" ? "npm run" : pm} build`,
      outputDir: "build",
      isStaticCompatible: true,
      hasNextStaticExport: null,
      hasApiRoutes: false,
      hasServerActions: false,
      warnings,
    };
  }

  // 5. Fallback Static HTML with package.json
  if (fs.existsSync(path.join(projectDir, "index.html"))) {
    return {
      framework: "static",
      frameworkLabel: "Static HTML",
      packageManager: pm,
      nodeVersion,
      installCmd: hasBuildScript ? installCmd : "",
      buildCmd: hasBuildScript ? buildCmd : "",
      outputDir: hasBuildScript ? "dist" : ".",
      isStaticCompatible: true,
      hasNextStaticExport: null,
      hasApiRoutes: false,
      hasServerActions: false,
      warnings,
    };
  }

  return {
    framework: "unknown",
    frameworkLabel: "Custom Node / Static",
    packageManager: pm,
    nodeVersion,
    installCmd,
    buildCmd,
    outputDir: "dist",
    isStaticCompatible: true,
    hasNextStaticExport: null,
    hasApiRoutes: false,
    hasServerActions: false,
    warnings,
  };
}
