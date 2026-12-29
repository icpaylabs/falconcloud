import fs from "node:fs";
import path from "node:path";
import {
  detectPackageManager,
  getBuildCmd,
  getInstallCmd,
  matchFramework,
} from "./frameworks.js";
import { auditNextStaticCompatibility } from "./nextAudit.js";
import type {
  PackageJsonShape,
  StackDetectionResult,
  StackWarning,
} from "./types.js";

export type {
  FrameworkDefinition,
  FrameworkType,
  PackageJsonShape,
  PackageManagerType,
  StackDetectionResult,
  StackWarning,
} from "./types.js";

export function detectStack(projectDir: string): StackDetectionResult {
  const warnings: StackWarning[] = [];
  const pkgPath = path.join(projectDir, "package.json");
  const pm = detectPackageManager(projectDir);

  if (!fs.existsSync(pkgPath)) {
    const matchedByConfig = matchFramework(projectDir, {});
    if (matchedByConfig) {
      const nextAudit =
        matchedByConfig.id === "nextjs"
          ? auditNextStaticCompatibility(projectDir, warnings)
          : null;

      return {
        framework: matchedByConfig.id,
        frameworkLabel: matchedByConfig.label,
        packageManager: pm,
        nodeVersion: null,
        installCmd: "",
        buildCmd: "",
        outputDir: matchedByConfig.outputDir,
        isStaticCompatible: nextAudit ? nextAudit.isStaticCompatible : true,
        hasNextStaticExport: nextAudit ? nextAudit.hasNextStaticExport : null,
        hasApiRoutes: nextAudit ? nextAudit.hasApiRoutes : false,
        hasServerActions: nextAudit ? nextAudit.hasServerActions : false,
        warnings,
      };
    }

    for (const staticCandidate of [".", "public", "docs", "dist", "build"]) {
      const htmlPath =
        staticCandidate === "."
          ? path.join(projectDir, "index.html")
          : path.join(projectDir, staticCandidate, "index.html");
      if (fs.existsSync(htmlPath)) {
        return {
          framework: "static",
          frameworkLabel: "Static HTML",
          packageManager: "none",
          nodeVersion: null,
          installCmd: "",
          buildCmd: "",
          outputDir: staticCandidate,
          isStaticCompatible: true,
          hasNextStaticExport: null,
          hasApiRoutes: false,
          hasServerActions: false,
          warnings,
        };
      }
    }

    if (
      fs.existsSync(path.join(projectDir, "index.php")) ||
      fs.existsSync(path.join(projectDir, "composer.json"))
    ) {
      warnings.push({
        code: "PHP_STATIC_ONLY",
        severity: "error",
        title: "PHP runtime not supported on ICP Asset Canisters",
        message:
          "ICP Asset Canisters serve static HTML/CSS/JS bundles. Export your PHP site to static HTML (e.g. dist/ or public/index.html) or use a Motoko backend canister for server logic.",
      });
      return {
        framework: "php",
        frameworkLabel: "PHP (Static Export Required)",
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

  const matched = matchFramework(projectDir, allDeps);
  if (matched) {
    if (matched.id === "nextjs") {
      const nextAudit = auditNextStaticCompatibility(projectDir, warnings);
      return {
        framework: "nextjs",
        frameworkLabel: matched.label,
        packageManager: pm,
        nodeVersion,
        installCmd,
        buildCmd: buildCmd || `${pm === "npm" ? "npm run" : pm} build`,
        outputDir: matched.outputDir,
        isStaticCompatible: nextAudit.isStaticCompatible,
        hasNextStaticExport: nextAudit.hasNextStaticExport,
        hasApiRoutes: nextAudit.hasApiRoutes,
        hasServerActions: nextAudit.hasServerActions,
        warnings,
      };
    }

    return {
      framework: matched.id,
      frameworkLabel: matched.label,
      packageManager: pm,
      nodeVersion,
      installCmd,
      buildCmd: buildCmd || `${pm === "npm" ? "npm run" : pm} build`,
      outputDir: matched.outputDir,
      isStaticCompatible: true,
      hasNextStaticExport: null,
      hasApiRoutes: false,
      hasServerActions: false,
      warnings,
    };
  }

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
