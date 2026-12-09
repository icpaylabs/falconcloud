import fs from "node:fs";
import path from "node:path";
import { NEXT_CONFIG_CANDIDATES } from "./frameworks.js";
import type { StackWarning } from "./types.js";

const IGNORED_DIRS = new Set(["node_modules", ".next", ".git", "dist", "out"]);

function scanDirectoryForFiles(
  dir: string,
  predicate: (filePath: string) => boolean,
  maxDepth = 5,
  currentDepth = 0
): string[] {
  if (currentDepth > maxDepth || !fs.existsSync(dir)) return [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const results: string[] = [];
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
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
    if (!fs.existsSync(dir)) continue;
    const files = scanDirectoryForFiles(dir, (fp) =>
      /\.(ts|tsx|js|jsx|mjs)$/.test(fp)
    );
    found.push(...files.map((fp) => path.relative(projectDir, fp)));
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

export function auditNextStaticCompatibility(
  projectDir: string,
  warnings: StackWarning[]
): {
  hasNextStaticExport: boolean;
  hasApiRoutes: boolean;
  hasServerActions: boolean;
  isStaticCompatible: boolean;
} {
  const { hasStaticExport, configFile } = checkNextStaticExport(projectDir);
  const apiRoutes = detectNextApiRoutes(projectDir);
  const serverActions = detectServerActions(projectDir);

  if (!hasStaticExport) {
    warnings.push({
      code: "NEXT_MISSING_STATIC_EXPORT",
      severity: "error",
      title: "Missing `output: 'export'` in Next.js config",
      message:
        "ICP Asset Canisters serve static files only. Add `output: 'export'` to your next.config file so `next build` emits the `./out` directory.",
      file: configFile ?? "next.config.ts",
    });
  }

  if (apiRoutes.length > 0) {
    warnings.push({
      code: "NEXT_API_ROUTES_DETECTED",
      severity: "warning",
      title: `${apiRoutes.length} Next.js API route(s) detected`,
      message:
        "Next.js Route Handlers / API routes require a Node.js server and cannot run inside an ICP Asset Canister. Move API logic to an ICP backend canister or external API.",
      file: apiRoutes[0],
    });
  }

  if (serverActions.length > 0) {
    warnings.push({
      code: "NEXT_SERVER_ACTIONS_DETECTED",
      severity: "warning",
      title: `${serverActions.length} file(s) using "use server" detected`,
      message:
        "Next.js Server Actions are incompatible with `output: 'export'`. Convert them to client-side calls or ICP canister actor calls.",
      file: serverActions[0],
    });
  }

  return {
    hasNextStaticExport: hasStaticExport,
    hasApiRoutes: apiRoutes.length > 0,
    hasServerActions: serverActions.length > 0,
    isStaticCompatible:
      hasStaticExport && apiRoutes.length === 0 && serverActions.length === 0,
  };
}
