import fs from "node:fs";
import path from "node:path";
import type { FrameworkDefinition, PackageManagerType } from "./types.js";

export const NEXT_CONFIG_CANDIDATES = [
  "next.config.ts",
  "next.config.mjs",
  "next.config.js",
  "next.config.cjs",
] as const;

export const FRAMEWORKS: readonly FrameworkDefinition[] = [
  {
    id: "nextjs",
    label: "Next.js",
    dependencies: ["next"],
    configFiles: NEXT_CONFIG_CANDIDATES,
    outputDir: "out",
  },
  {
    id: "astro",
    label: "Astro",
    dependencies: ["astro"],
    configFiles: [
      "astro.config.ts",
      "astro.config.mts",
      "astro.config.mjs",
      "astro.config.js",
      "astro.config.cjs",
    ],
    outputDir: "dist",
  },
  {
    id: "vite",
    label: "Vite",
    dependencies: ["vite"],
    configFiles: [
      "vite.config.ts",
      "vite.config.mts",
      "vite.config.mjs",
      "vite.config.js",
      "vite.config.cjs",
    ],
    outputDir: "dist",
  },
  {
    id: "cra",
    label: "Create React App",
    dependencies: ["react-scripts"],
    configFiles: [],
    outputDir: "build",
  },
];

const INSTALL_COMMANDS: Record<PackageManagerType, string> = {
  pnpm: "pnpm install --frozen-lockfile",
  yarn: "yarn install --frozen-lockfile",
  bun: "bun install --frozen-lockfile",
  npm: "npm install",
  none: "",
};

const BUILD_COMMANDS: Record<PackageManagerType, string> = {
  pnpm: "pnpm run build",
  yarn: "yarn build",
  bun: "bun run build",
  npm: "npm run build",
  none: "",
};

export function detectPackageManager(projectDir: string): PackageManagerType {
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

export function getInstallCmd(pm: PackageManagerType): string {
  return INSTALL_COMMANDS[pm];
}

export function getBuildCmd(pm: PackageManagerType, hasBuildScript: boolean): string {
  if (!hasBuildScript) return "";
  return BUILD_COMMANDS[pm];
}

export function matchFramework(
  projectDir: string,
  allDeps: Record<string, string>
): FrameworkDefinition | null {
  for (const fw of FRAMEWORKS) {
    const hasConfig = fw.configFiles.some((file) =>
      fs.existsSync(path.join(projectDir, file))
    );
    const hasDep = fw.dependencies.some((dep) => dep in allDeps);
    if (hasConfig || hasDep) {
      return fw;
    }
  }
  return null;
}
