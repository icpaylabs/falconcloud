export type FrameworkType =
  | "nextjs"
  | "vite"
  | "astro"
  | "cra"
  | "nuxt"
  | "sveltekit"
  | "angular"
  | "gatsby"
  | "docusaurus"
  | "remix"
  | "php"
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

export interface PackageJsonShape {
  name?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  engines?: {
    node?: string;
  };
}

export interface FrameworkDefinition {
  id: Exclude<FrameworkType, "static" | "unknown">;
  label: string;
  dependencies: readonly string[];
  configFiles: readonly string[];
  outputDir: string;
}

export interface MotokoBackendDetection {
  detected: boolean;
  backendDir: string;
  entryFile: string | null;
  hasIcpYaml: boolean;
  hasFalconYaml: boolean;
  hasDfxJson: boolean;
  hasMopsToml: boolean;
  canisterName: string | null;
}
