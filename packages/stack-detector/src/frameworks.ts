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
  {
    id: "nuxt",
    label: "Nuxt",
    dependencies: ["nuxt", "nuxt3"],
    configFiles: ["nuxt.config.ts", "nuxt.config.mjs", "nuxt.config.js"],
    outputDir: ".output/public",
  },
  {
    id: "sveltekit",
    label: "SvelteKit",
    dependencies: ["@sveltejs/kit"],
    configFiles: ["svelte.config.js", "svelte.config.ts", "svelte.config.mjs"],
    outputDir: "build",
  },
  {
    id: "angular",
    label: "Angular",
    dependencies: ["@angular/core"],
    configFiles: ["angular.json"],
    outputDir: "dist",
  },
  {
    id: "gatsby",
    label: "Gatsby",
    dependencies: ["gatsby"],
    configFiles: ["gatsby-config.ts", "gatsby-config.js", "gatsby-config.mjs"],
    outputDir: "public",
  },
  {
    id: "docusaurus",
    label: "Docusaurus",
    dependencies: ["@docusaurus/core"],
    configFiles: ["docusaurus.config.ts", "docusaurus.config.js", "docusaurus.config.mjs"],
    outputDir: "build",
  },
  {
    id: "remix",
    label: "Remix / React Router",
    dependencies: ["@remix-run/react", "@react-router/dev"],
    configFiles: ["remix.config.js", "react-router.config.ts"],
    outputDir: "build/client",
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
  // Walk up to 3 parent directories to support monorepo root lockfiles
  let cur = path.resolve(projectDir);
  for (let depth = 0; depth < 4; depth++) {
    if (fs.existsSync(path.join(cur, "pnpm-lock.yaml"))) return "pnpm";
    if (fs.existsSync(path.join(cur, "yarn.lock"))) return "yarn";
    if (
      fs.existsSync(path.join(cur, "bun.lock")) ||
      fs.existsSync(path.join(cur, "bun.lockb"))
    ) {
      return "bun";
    }
    if (fs.existsSync(path.join(cur, "package-lock.json"))) return "npm";
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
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
