import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { collectDirectoryAssets } from "@falconcloud/icp-deployer";
import { detectMotokoBackend, detectStack } from "@falconcloud/stack-detector";
import { ARTIFACTS_DIR, WORK_DIR } from "./config.js";
import {
  cloneRepository,
  copyDirectoryRecursive,
  discoverFrontendRootDirs,
  normalizeRepoInput,
} from "./git.js";
import { applyTranslatedIcAssets } from "./ic-assets-translator.js";
import { compileMotokoBackend } from "./motoko-deploy.js";
import { autoAdaptNextForStaticExport } from "./next-adapt.js";
import {
  clearJob,
  emitCallback,
  flushLogBatch,
  registerJob,
  runProcess,
  sendLog,
} from "./process.js";

export interface BuildJobInput {
  deploymentId: string;
  repoUrl: string;
  branch: string;
  rootDir: string;
  deployTarget?: "fullstack" | "frontend" | "backend";
  installCmd: string;
  buildCmd: string;
  outputDir: string;
  backendDir?: string;
  backendCanisterName?: string;
  backendEntryFile?: string;
  envVars: Array<{ key: string; value: string }>;
  callbackBaseUrl: string;
  githubToken?: string;
}

export async function executeBuildJob(input: BuildJobInput): Promise<void> {
  const { deploymentId, callbackBaseUrl } = input;
  const signal = registerJob(deploymentId);
  const jobDir = path.join(WORK_DIR, deploymentId);
  const repoDir = path.join(jobDir, "repo");
  const artifactDir = path.join(jobDir, "artifact");

  fs.rmSync(jobDir, { recursive: true, force: true });
  fs.mkdirSync(jobDir, { recursive: true });

  const envFilesCreated: string[] = [];

  try {
    const normalized = normalizeRepoInput(input.repoUrl, input.branch, input.rootDir);
    const { repoUrl, branch, rootDir } = normalized;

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

    const deployTarget = input.deployTarget ?? "frontend";
    const shouldBuildFrontend = deployTarget !== "backend";
    const shouldBuildBackend = deployTarget !== "frontend";

    let effectiveRootDir = rootDir;
    if (shouldBuildFrontend) {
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
    }

    const projectDir = path.resolve(repoDir, effectiveRootDir);
    if (shouldBuildFrontend && !fs.existsSync(projectDir)) {
      throw new Error(`Root directory "${effectiveRootDir}" does not exist in repo`);
    }

    const hasPackageJson =
      shouldBuildFrontend && fs.existsSync(path.join(projectDir, "package.json"));
    const detected = shouldBuildFrontend ? detectStack(projectDir) : null;
    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "cloning",
      "success",
      detected
        ? `Cloned commit ${commitSha} — detected ${detected.frameworkLabel} (${detected.packageManager}).`
        : `Cloned commit ${commitSha} — backend-only Motoko target (skipping frontend stack detection).`
    );

    if (detected?.framework === "nextjs") {
      const adaptations = autoAdaptNextForStaticExport(projectDir);
      for (const action of adaptations) {
        await sendLog(callbackBaseUrl, deploymentId, "cloning", "info", `[Auto-Adapt] ${action}`);
      }
    }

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

function isBinaryAvailable(bin: string): boolean {
  try {
    execFileSync("which", [bin], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function rewritePmCommand(cmd: string, targetPm: "npm" | "npx-pnpm" | "npx-yarn"): string {
  const trimmed = cmd.trim();
  if (targetPm === "npx-pnpm" && /^pnpm(\s|$)/.test(trimmed)) {
    return trimmed.replace(/^pnpm\b/, "npx --yes pnpm");
  }
  if (targetPm === "npx-yarn" && /^yarn(\s|$)/.test(trimmed)) {
    return trimmed.replace(/^yarn\b/, "npx --yes yarn");
  }
  if (targetPm === "npm") {
    if (/^(pnpm|yarn|bun)\s+install\b/.test(trimmed) || /^(pnpm|yarn|bun)$/.test(trimmed)) {
      return "npm install --legacy-peer-deps";
    }
    if (/^(pnpm|yarn|bun)\s+run\s+/.test(trimmed)) {
      return trimmed.replace(/^(pnpm|yarn|bun)\s+run\s+/, "npm run ");
    }
    if (/^(pnpm|yarn|bun)\s+/.test(trimmed)) {
      return trimmed.replace(/^(pnpm|yarn|bun)\s+/, "npm run ");
    }
  }
  return trimmed;
}

function isMonorepoRoot(repoDir: string, projectDir: string): boolean {
  if (path.resolve(repoDir) === path.resolve(projectDir)) return false;
  if (fs.existsSync(path.join(repoDir, "pnpm-workspace.yaml"))) return true;
  const rootPkgPath = path.join(repoDir, "package.json");
  if (!fs.existsSync(rootPkgPath)) return false;
  try {
    const pkg = JSON.parse(fs.readFileSync(rootPkgPath, "utf8")) as {
      workspaces?: unknown;
    };
    return Boolean(pkg.workspaces);
  } catch {
    return false;
  }
}

function computeLockfileHash(dir: string): string | null {
  for (const name of ["pnpm-lock.yaml", "package-lock.json", "yarn.lock", "bun.lock", "bun.lockb"]) {
    const full = path.join(dir, name);
    if (fs.existsSync(full)) {
      const h = crypto.createHash("sha256");
      h.update(name);
      h.update(fs.readFileSync(full));
      return h.digest("hex").slice(0, 16);
    }
  }
  return null;
}

    let installCmd =
      shouldBuildFrontend && hasPackageJson
        ? input.installCmd?.trim() || detected?.installCmd || "npm install"
        : "";
    let usedNpmFallback = false;
    const installCwd =
      installCmd && isMonorepoRoot(repoDir, projectDir) ? repoDir : projectDir;
    const lockHash = installCmd ? computeLockfileHash(installCwd) : null;
    const nmCacheDir = lockHash
      ? path.join(ARTIFACTS_DIR, "_nm_cache", lockHash)
      : null;

    if (installCmd) {
      if (installCwd !== projectDir) {
        await sendLog(
          callbackBaseUrl,
          deploymentId,
          "installing",
          "info",
          "[Monorepo] Workspace root detected — installing dependencies from repository root."
        );
      }

      if (nmCacheDir && fs.existsSync(nmCacheDir)) {
        const targetNm = path.join(installCwd, "node_modules");
        if (!fs.existsSync(targetNm)) {
          await sendLog(
            callbackBaseUrl,
            deploymentId,
            "installing",
            "info",
            `[Cache] Restoring cached node_modules (${lockHash})...`
          );
          fs.cpSync(nmCacheDir, targetNm, { recursive: true });
        }
      }
      const leadBin = installCmd.trim().split(/\s+/)[0] ?? "";
      if ((leadBin === "pnpm" || leadBin === "yarn" || leadBin === "bun") && !isBinaryAvailable(leadBin)) {
        if (leadBin === "pnpm" && isBinaryAvailable("npx")) {
          await sendLog(
            callbackBaseUrl,
            deploymentId,
            "installing",
            "warn",
            `"pnpm" is not installed globally — using npx pnpm fallback.`
          );
          installCmd = rewritePmCommand(installCmd, "npx-pnpm");
        } else if (leadBin === "yarn" && isBinaryAvailable("npx")) {
          await sendLog(
            callbackBaseUrl,
            deploymentId,
            "installing",
            "warn",
            `"yarn" is not installed globally — using npx yarn fallback.`
          );
          installCmd = rewritePmCommand(installCmd, "npx-yarn");
        } else {
          await sendLog(
            callbackBaseUrl,
            deploymentId,
            "installing",
            "warn",
            `"${leadBin}" is not installed globally — falling back to npm.`
          );
          installCmd = rewritePmCommand(installCmd, "npm");
          usedNpmFallback = true;
        }
      }

      await sendLog(callbackBaseUrl, deploymentId, "installing", "info", `Running: ${installCmd}`, "installing");
      let installRes = await runProcess(installCmd, [], {
        cwd: installCwd,
        env: injectedEnv,
        shell: true,
        deploymentId,
        onLine: (line, isErr) => {
          void sendLog(callbackBaseUrl, deploymentId, "installing", isErr ? "warn" : "info", line);
        },
      });
      if (signal.aborted) return;

      if (installRes.code !== 0 && !usedNpmFallback && !installCmd.startsWith("npm ")) {
        await sendLog(
          callbackBaseUrl,
          deploymentId,
          "installing",
          "warn",
          `Primary install exited with ${installRes.code} — retrying with npm install --legacy-peer-deps...`
        );
        usedNpmFallback = true;
        installRes = await runProcess("npm install --legacy-peer-deps", [], {
          cwd: installCwd,
          env: injectedEnv,
          shell: true,
          deploymentId,
          onLine: (line, isErr) => {
            void sendLog(callbackBaseUrl, deploymentId, "installing", isErr ? "warn" : "info", line);
          },
        });
        if (signal.aborted) return;
      }

      if (installRes.code !== 0) {
        throw new Error(`Install command failed with exit code ${installRes.code}`);
      }
      if (nmCacheDir && !fs.existsSync(nmCacheDir)) {
        const builtNm = path.join(installCwd, "node_modules");
        if (fs.existsSync(builtNm)) {
          fs.mkdirSync(path.dirname(nmCacheDir), { recursive: true });
          fs.cpSync(builtNm, nmCacheDir, { recursive: true });
        }
      }
      await sendLog(callbackBaseUrl, deploymentId, "installing", "success", "Dependencies installed cleanly.");
    } else {
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "installing",
        "info",
        shouldBuildFrontend
          ? "Static project detected — skipping package installation."
          : "Backend-only target — skipping frontend npm install.",
        "installing"
      );
    }

    if (signal.aborted) return;
    const detectedBackend = shouldBuildBackend ? detectMotokoBackend(repoDir) : null;
    const motokoBackend = shouldBuildBackend
      ? detectedBackend ??
        (deployTarget === "backend"
          ? {
              detected: true,
              backendDir: input.backendDir?.trim() || "backend",
              canisterName: input.backendCanisterName?.trim() || "app",
              entryFile:
                input.backendEntryFile?.trim() ||
                `${input.backendDir?.trim() || "backend"}/src/main.mo`,
              hasIcpYaml: fs.existsSync(path.join(repoDir, "icp.yaml")),
              hasFalconYaml: fs.existsSync(path.join(repoDir, "falcon.yaml")),
              hasMopsToml:
                fs.existsSync(path.join(repoDir, "mops.toml")) ||
                fs.existsSync(
                  path.join(repoDir, input.backendDir?.trim() || "backend", "mops.toml")
                ),
            }
          : null)
      : null;

    let compiledBackendWasmBytes = 0;
    let compiledBackendWasmHash = "";
    if (motokoBackend) {
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "building",
        "info",
        `Motoko backend detected (${motokoBackend.entryFile ?? motokoBackend.backendDir}). Running pre-flight audit & compile...`,
        "building"
      );
      const compiledBackend = await compileMotokoBackend({
        repoDir,
        backendDir: input.backendDir?.trim() || motokoBackend.backendDir,
        canisterName:
          input.backendCanisterName?.trim() || motokoBackend.canisterName || "backend",
        entryFile: input.backendEntryFile?.trim() || motokoBackend.entryFile,
        hasFalconYaml: motokoBackend.hasFalconYaml,
        hasIcpYaml: motokoBackend.hasIcpYaml,
        hasMopsToml: motokoBackend.hasMopsToml,
        onLine: (line, isErr) => {
          void sendLog(callbackBaseUrl, deploymentId, "building", isErr ? "warn" : "info", line);
        },
      });
      const backendCacheDir = path.join(ARTIFACTS_DIR, deploymentId, "backend");
      fs.mkdirSync(backendCacheDir, { recursive: true });
      const destWasm = path.join(backendCacheDir, `${compiledBackend.canisterName}.wasm`);
      fs.copyFileSync(compiledBackend.wasmPath, destWasm);
      const wasmBuf = fs.readFileSync(destWasm);
      compiledBackendWasmBytes = wasmBuf.length;
      compiledBackendWasmHash = crypto.createHash("sha256").update(wasmBuf).digest("hex");
      if (compiledBackend.didPath) {
        fs.copyFileSync(
          compiledBackend.didPath,
          path.join(backendCacheDir, `${compiledBackend.canisterName}.did`)
        );
      }
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "building",
        "success",
        `Motoko backend (${compiledBackend.canisterName}.wasm, ${(compiledBackendWasmBytes / 1024).toFixed(1)} KB) compiled and verified cleanly.`
      );
    }

    if (signal.aborted) return;

    if (!shouldBuildFrontend) {
      for (const file of envFilesCreated) {
        if (fs.existsSync(file)) fs.rmSync(file, { force: true });
      }
      fs.rmSync(repoDir, { recursive: true, force: true });
      await flushLogBatch(deploymentId);
      await emitCallback(callbackBaseUrl, `/api/deployments/${deploymentId}/build-ready`, {
        commitSha,
        assetCount: 1,
        totalBytes: compiledBackendWasmBytes,
        manifestHash: compiledBackendWasmHash,
        hasBackend: true,
        hasFrontend: false,
      });
      return;
    }

    let buildCmd = hasPackageJson ? input.buildCmd?.trim() || detected?.buildCmd || "npm run build" : "";
    if (buildCmd) {
      if (usedNpmFallback) {
        buildCmd = rewritePmCommand(buildCmd, "npm");
      } else {
        const buildBin = buildCmd.trim().split(/\s+/)[0] ?? "";
        if (buildBin === "pnpm" && !isBinaryAvailable("pnpm")) {
          buildCmd = isBinaryAvailable("npx")
            ? rewritePmCommand(buildCmd, "npx-pnpm")
            : rewritePmCommand(buildCmd, "npm");
        } else if (buildBin === "yarn" && !isBinaryAvailable("yarn")) {
          buildCmd = isBinaryAvailable("npx")
            ? rewritePmCommand(buildCmd, "npx-yarn")
            : rewritePmCommand(buildCmd, "npm");
        } else if (buildBin === "bun" && !isBinaryAvailable("bun")) {
          buildCmd = rewritePmCommand(buildCmd, "npm");
        }
      }
      await sendLog(callbackBaseUrl, deploymentId, "building", "info", `Running: ${buildCmd}`, "building");
      const buildRes = await runProcess(buildCmd, [], {
        cwd: projectDir,
        env: injectedEnv,
        shell: true,
        deploymentId,
        onLine: (line, isErr) => {
          void sendLog(callbackBaseUrl, deploymentId, "building", isErr ? "warn" : "info", line);
        },
      });
      if (buildRes.code !== 0) {
        throw new Error(`Build command failed with exit code ${buildRes.code}`);
      }
      await sendLog(callbackBaseUrl, deploymentId, "building", "success", "Production static bundle built successfully.");
    } else {
      await sendLog(callbackBaseUrl, deploymentId, "building", "info", "Packaging static HTML assets directly.", "building");
    }

    for (const file of envFilesCreated) {
      if (fs.existsSync(file)) fs.rmSync(file, { force: true });
    }

    const rawOut = input.outputDir?.trim();
    let outRel = !hasPackageJson
      ? detected?.outputDir || "."
      : rawOut && !(detected?.framework === "nextjs" && rawOut === "dist")
        ? rawOut
        : detected?.outputDir || ".";
    let builtOutDir = path.resolve(projectDir, outRel);
    if (!fs.existsSync(builtOutDir)) {
      const fallbackOut = ["out", "dist", "build", ".output/public", "public", "docs"].find((cand) =>
        fs.existsSync(path.join(projectDir, cand, "index.html"))
      );
      if (fallbackOut) {
        outRel = fallbackOut;
        builtOutDir = path.resolve(projectDir, fallbackOut);
      } else {
        throw new Error(`Configured output directory "${outRel}" was not produced by the build.`);
      }
    }

    copyDirectoryRecursive(builtOutDir, artifactDir);
    const translatedRules = applyTranslatedIcAssets(artifactDir, projectDir, repoDir);
    if (translatedRules > 0) {
      await sendLog(callbackBaseUrl, deploymentId, "building", "info", `Translated ${translatedRules} vercel.json / netlify.toml rule(s) into .ic-assets.json5.`);
    }
    const collected = collectDirectoryAssets(artifactDir);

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

    if (signal.aborted) return;
    fs.rmSync(repoDir, { recursive: true, force: true });
    await flushLogBatch(deploymentId);
    await emitCallback(callbackBaseUrl, `/api/deployments/${deploymentId}/build-ready`, {
      commitSha,
      assetCount: collected.assets.length,
      totalBytes: collected.totalBytes,
      manifestHash: collected.manifestHash,
      hasBackend: Boolean(motokoBackend),
      hasFrontend: true,
    });
  } catch (err) {
    for (const file of envFilesCreated) {
      if (fs.existsSync(file)) fs.rmSync(file, { force: true });
    }
    if (signal.aborted) return;
    const message = err instanceof Error ? err.message : String(err);
    await sendLog(callbackBaseUrl, deploymentId, "building", "error", `Build failed: ${message}`, "failed");
    await emitCallback(callbackBaseUrl, `/api/deployments/${deploymentId}/runner-events`, {
      phase: "building",
      level: "error",
      message,
      status: "failed",
      errorSummary: message,
    });
  } finally {
    clearJob(deploymentId);
    fs.rmSync(jobDir, { recursive: true, force: true });
  }
}
