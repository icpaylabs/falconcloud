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
  installCmd: string;
  buildCmd: string;
  outputDir: string;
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

    const installCmd = hasPackageJson ? input.installCmd?.trim() || detected.installCmd : "";
    if (installCmd) {
      await sendLog(callbackBaseUrl, deploymentId, "installing", "info", `Running: ${installCmd}`, "installing");
      const installRes = await runProcess(installCmd, [], {
        cwd: projectDir,
        env: injectedEnv,
        shell: true,
        deploymentId,
        onLine: (line, isErr) => {
          void sendLog(callbackBaseUrl, deploymentId, "installing", isErr ? "warn" : "info", line);
        },
      });
      if (signal.aborted) return;
      if (installRes.code !== 0) {
        throw new Error(`Install command failed with exit code ${installRes.code}`);
      }
      await sendLog(callbackBaseUrl, deploymentId, "installing", "success", "Dependencies installed cleanly.");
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

    if (signal.aborted) return;
    const motokoBackend = detectMotokoBackend(repoDir);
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
        canisterName: motokoBackend.canisterName ?? "backend",
        entryFile: motokoBackend.entryFile,
        hasFalconYaml: motokoBackend.hasFalconYaml,
        hasIcpYaml: motokoBackend.hasIcpYaml,
        hasMopsToml: motokoBackend.hasMopsToml,
        onLine: (line, isErr) => {
          void sendLog(callbackBaseUrl, deploymentId, "building", isErr ? "warn" : "info", line);
        },
      });
      const backendCacheDir = path.join(ARTIFACTS_DIR, deploymentId, "backend");
      fs.mkdirSync(backendCacheDir, { recursive: true });
      fs.copyFileSync(
        compiledBackend.wasmPath,
        path.join(backendCacheDir, `${compiledBackend.canisterName}.wasm`)
      );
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
        `Motoko backend (${compiledBackend.canisterName}.wasm) compiled and verified cleanly.`
      );
    }

    if (signal.aborted) return;
    const buildCmd = hasPackageJson ? input.buildCmd?.trim() || detected.buildCmd : "";
    if (buildCmd) {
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
    const outRel = !hasPackageJson
      ? "."
      : rawOut && !(detected.framework === "nextjs" && rawOut === "dist")
        ? rawOut
        : detected.outputDir || ".";
    const builtOutDir = path.resolve(projectDir, outRel);
    if (!fs.existsSync(builtOutDir)) {
      throw new Error(`Configured output directory "${outRel}" was not produced by the build.`);
    }

    copyDirectoryRecursive(builtOutDir, artifactDir);
    const translatedRules = applyTranslatedIcAssets(artifactDir, projectDir, repoDir);
    if (translatedRules > 0) {
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "building",
        "info",
        `Translated ${translatedRules} vercel.json / netlify.toml rule(s) into .ic-assets.json5.`
      );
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
