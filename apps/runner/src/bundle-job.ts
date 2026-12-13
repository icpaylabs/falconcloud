import fs from "node:fs";
import path from "node:path";
import { collectDirectoryAssets } from "@falconcloud/icp-deployer";
import { ARTIFACTS_DIR, WORK_DIR } from "./config.js";
import { copyDirectoryRecursive, sanitizeRootDir } from "./git.js";
import { applyTranslatedIcAssets } from "./ic-assets-translator.js";
import { emitCallback, flushLogBatch, sendLog } from "./process.js";

export interface BundleJobInput {
  deploymentId: string;
  callbackBaseUrl: string;
  files: Array<{ path: string; contentBase64: string }>;
}

export async function executeBundleJob(input: BundleJobInput): Promise<void> {
  const { deploymentId, callbackBaseUrl, files } = input;
  const jobDir = path.join(WORK_DIR, deploymentId);
  const artifactDir = path.join(jobDir, "artifact");

  fs.rmSync(jobDir, { recursive: true, force: true });
  fs.mkdirSync(artifactDir, { recursive: true });

  try {
    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "building",
      "info",
      `Packaging ${files.length} uploaded static asset(s)...`,
      "building"
    );

    for (const file of files) {
      const safeRel = sanitizeRootDir(file.path);
      if (!safeRel || safeRel === ".") continue;
      const dest = path.resolve(artifactDir, safeRel);
      if (!dest.startsWith(artifactDir + path.sep)) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, Buffer.from(file.contentBase64, "base64"));
    }

    applyTranslatedIcAssets(artifactDir, artifactDir, artifactDir);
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
      `Static bundle ready: ${collected.assets.length} files (${(collected.totalBytes / 1024).toFixed(1)} KB), manifest ${collected.manifestHash.slice(0, 12)}.`
    );

    await flushLogBatch(deploymentId);
    await emitCallback(callbackBaseUrl, `/api/deployments/${deploymentId}/build-ready`, {
      commitSha: "static-upload",
      assetCount: collected.assets.length,
      totalBytes: collected.totalBytes,
      manifestHash: collected.manifestHash,
      hasBackend: false,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await sendLog(callbackBaseUrl, deploymentId, "building", "error", `Bundle failed: ${message}`, "failed");
    await emitCallback(callbackBaseUrl, `/api/deployments/${deploymentId}/runner-events`, {
      phase: "building",
      level: "error",
      message,
      status: "failed",
      errorSummary: message,
    });
  } finally {
    fs.rmSync(jobDir, { recursive: true, force: true });
  }
}
