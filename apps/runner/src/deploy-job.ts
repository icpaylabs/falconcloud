import fs from "node:fs";
import path from "node:path";
import {
  collectDirectoryAssets,
  deployDirectoryToAssetCanister,
  loadIcpCliIdentity,
} from "@falconcloud/icp-deployer";
import { ARTIFACTS_DIR, WORK_DIR } from "./config.js";
import { copyDirectoryRecursive } from "./git.js";
import { deployMotokoBackendCanister } from "./motoko-deploy.js";
import { emitCallback, flushLogBatch, runProcess, sendLog } from "./process.js";

export interface DeployJobInput {
  deploymentId: string;
  deployTarget?: "fullstack" | "frontend" | "backend";
  canisterId?: string;
  backendCanisterId?: string;
  icHost: string;
  manifestHash?: string;
  callbackBaseUrl: string;
  cyclesQuoted?: string;
  subaccountHex?: string;
  expectedIcp?: string;
  simulateOnChain?: boolean;
}

export async function executeDeployJob(input: DeployJobInput): Promise<void> {
  const { deploymentId, callbackBaseUrl } = input;
  const jobDir = path.join(WORK_DIR, deploymentId);
  const jobArtifactDir = path.join(jobDir, "artifact");
  const cachedArtifactDir = input.manifestHash
    ? path.join(ARTIFACTS_DIR, input.manifestHash)
    : "";

  const artifactDir = fs.existsSync(jobArtifactDir)
    ? jobArtifactDir
    : cachedArtifactDir && fs.existsSync(cachedArtifactDir)
      ? cachedArtifactDir
      : "";

  const dfxDir = path.join(WORK_DIR, `mainnet-${deploymentId}`);

  const deployTarget = input.deployTarget ?? "frontend";
  const backendArtifactDir = path.join(ARTIFACTS_DIR, deploymentId, "backend");
  const backendWasmFile = fs.existsSync(backendArtifactDir)
    ? fs.readdirSync(backendArtifactDir).find((f) => f.endsWith(".wasm"))
    : undefined;

  try {
    if (deployTarget !== "backend" && !artifactDir) {
      throw new Error(
        `Built artifact not found for deployment ${deploymentId} (manifest ${input.manifestHash ?? "none"})`
      );
    }
    if (deployTarget === "backend" && !backendWasmFile) {
      throw new Error(`Compiled backend WASM not found for deployment ${deploymentId}`);
    }

    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "provisioning_canister",
      "info",
      "Payment verified on ICP Ledger. Provisioning target ICP Asset Canister...",
      "provisioning_canister"
    );

    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "provisioning_canister",
      "info",
      "Checking operator Cycles Ledger balance on ICP Mainnet...",
      "provisioning_canister"
    );

    const balRes = await runProcess(
      "icp",
      ["cycles", "balance", "-n", "https://icp-api.io", "-k", "mainnet"],
      { cwd: WORK_DIR }
    );
    const rawCyclesMatch = balRes.stdout.match(/Balance:\s*([0-9_]+)\s*cycles/i);
    const currentCycles = rawCyclesMatch ? Number(rawCyclesMatch[1].replace(/_/g, "")) : 0;
    const currentTc = currentCycles / 1_000_000_000_000;
    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "provisioning_canister",
      "info",
      `Current mainnet Cycles Ledger balance: ${currentTc.toFixed(3)} TC (${currentCycles.toLocaleString()} cycles)`
    );

    const isExistingCanister = Boolean(
      input.canisterId && !input.canisterId.endsWith("-aaaab-cai")
    );
    const minRequiredTc =
      (deployTarget !== "backend" ? (isExistingCanister ? 0.35 : 1.25) : 0) +
      (backendWasmFile ? (input.backendCanisterId ? 0.35 : 1.25) : 0);

    if (currentTc < minRequiredTc) {
      const mintNetworkArgs = ["-n", "https://icp-api.io", "-k", "mainnet"];
      if (input.subaccountHex) {
        const paidIcpNum = parseFloat(input.expectedIcp || "1.05");
        const mintableIcp = Math.max(0.01, paidIcpNum - 0.0002).toFixed(4);
        await sendLog(
          callbackBaseUrl,
          deploymentId,
          "provisioning_canister",
          "info",
          `Converting ${mintableIcp} ICP from payment subaccount ${input.subaccountHex.slice(0, 12)}... to Cycles on ICP Mainnet...`
        );
        const subMint = await runProcess(
          "icp",
          ["cycles", "mint", "--icp", mintableIcp, "--from-subaccount", input.subaccountHex, ...mintNetworkArgs],
          {
            cwd: WORK_DIR,
            onLine: (line) => {
              void sendLog(callbackBaseUrl, deploymentId, "provisioning_canister", "info", line);
            },
          }
        );
        if (subMint.code !== 0) {
          throw new Error(`Cycles conversion from subaccount failed: ${subMint.stderr.trim() || subMint.stdout.trim()}`);
        }
      } else {
        const neededTc = Math.max(0.35, minRequiredTc + 0.05 - currentTc).toFixed(2);
        await sendLog(
          callbackBaseUrl,
          deploymentId,
          "provisioning_canister",
          "info",
          `Converting ICP to ${neededTc}t Cycles from operator balance on ICP Mainnet via icp cycles mint...`
        );
        const mainMint = await runProcess(
          "icp",
          ["cycles", "mint", "--cycles", `${neededTc}t`, ...mintNetworkArgs],
          {
            cwd: WORK_DIR,
            onLine: (line) => {
              void sendLog(callbackBaseUrl, deploymentId, "provisioning_canister", "info", line);
            },
          }
        );
        if (mainMint.code !== 0) {
          throw new Error(`Cycles conversion failed: ${mainMint.stderr.trim() || mainMint.stdout.trim()}`);
        }
      }
      await sendLog(callbackBaseUrl, deploymentId, "provisioning_canister", "success", "ICP converted to Cycles on ICP Mainnet!");
    }

    let deployedBackendCanisterId: string | undefined;
    if (backendWasmFile) {
      const deployedBackend = await deployMotokoBackendCanister({
        cwd: WORK_DIR,
        wasmPath: path.join(backendArtifactDir, backendWasmFile),
        existingCanisterId: input.backendCanisterId,
        onLine: (line, isErr) => {
          void sendLog(
            callbackBaseUrl,
            deploymentId,
            "provisioning_canister",
            isErr ? "warn" : "info",
            line
          );
        },
      });
      deployedBackendCanisterId = deployedBackend.canisterId;
    }

    if (deployTarget === "backend" && deployedBackendCanisterId) {
      const candidUrl = `https://a4gq6-oaaaa-aaaab-qaa4q-cai.raw.icp0.io/?id=${deployedBackendCanisterId}`;
      const wasmBytes = fs.statSync(path.join(backendArtifactDir, backendWasmFile!)).size;
      await sendLog(
        callbackBaseUrl,
        deploymentId,
        "committing",
        "success",
        `Motoko Backend Canister deployed 100% On-Chain! Canister: ${deployedBackendCanisterId} — Candid UI: ${candidUrl}`,
        "live"
      );
      await flushLogBatch(deploymentId);
      await emitCallback(callbackBaseUrl, `/api/deployments/${deploymentId}/deploy-complete`, {
        backendCanisterId: deployedBackendCanisterId,
        liveUrl: candidUrl,
        assetCount: 1,
        totalBytes: wasmBytes,
        manifestHash: input.manifestHash,
        cyclesFunded: input.cyclesQuoted ?? "1250000000000",
        backendCyclesFunded: input.cyclesQuoted ?? "1250000000000",
        network: "ic",
      });
      return;
    }

    fs.rmSync(dfxDir, { recursive: true, force: true });
    fs.mkdirSync(dfxDir, { recursive: true });
    const siteOutDir = path.join(dfxDir, "out");
    copyDirectoryRecursive(artifactDir, siteOutDir);

    const collected = collectDirectoryAssets(siteOutDir);

    fs.writeFileSync(
      path.join(dfxDir, "dfx.json"),
      JSON.stringify({ canisters: { site: { type: "assets", source: ["out"] } }, version: 1 }, null, 2),
      "utf8"
    );

    if (input.canisterId && !input.canisterId.endsWith("-aaaab-cai")) {
      fs.writeFileSync(
        path.join(dfxDir, "canister_ids.json"),
        JSON.stringify({ site: { ic: input.canisterId } }, null, 2),
        "utf8"
      );
    }

    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "uploading_assets",
      "info",
      `Deploying ${collected.assets.length} assets (${(collected.totalBytes / (1024 * 1024)).toFixed(1)} MB) to ICP Mainnet Asset Canister...`,
      "uploading_assets"
    );

    let mainnetCanisterId = isExistingCanister ? input.canisterId!.trim() : "";
    let liveUrl = mainnetCanisterId ? `https://${mainnetCanisterId}.icp0.io` : "";
    let deployedViaSdk = false;

    if (isExistingCanister && mainnetCanisterId) {
      const operatorIdentity = loadIcpCliIdentity();
      if (operatorIdentity) {
        try {
          await sendLog(
            callbackBaseUrl,
            deploymentId,
            "uploading_assets",
            "info",
            `Uploading ${collected.assets.length} assets to ${mainnetCanisterId} via @icp-sdk/core (SHA-256 diff + chunked batch)...`,
            "uploading_assets"
          );
          const sdkRes = await deployDirectoryToAssetCanister({
            canisterId: mainnetCanisterId,
            host: input.icHost || "https://icp-api.io",
            identity: operatorIdentity,
            dirPath: siteOutDir,
            onProgress: (evt) => {
              void sendLog(callbackBaseUrl, deploymentId, evt.phase, "info", evt.message, evt.phase);
            },
          });
          liveUrl = sdkRes.liveUrl;
          deployedViaSdk = true;
        } catch (sdkErr) {
          const msg = sdkErr instanceof Error ? sdkErr.message : String(sdkErr);
          await sendLog(
            callbackBaseUrl,
            deploymentId,
            "uploading_assets",
            "warn",
            `@icp-sdk/core direct upload fallback (${msg}); retrying via dfx...`
          );
        }
      }
    }

    if (!deployedViaSdk) {
      const deployArgs = isExistingCanister
        ? ["deploy", "site", "--network", "ic", "--yes"]
        : ["deploy", "site", "--network", "ic", "--with-cycles", "1200000000000", "--yes"];

      const deployCmd = await runProcess("dfx", deployArgs, {
        cwd: dfxDir,
        onLine: (line) => {
          void sendLog(callbackBaseUrl, deploymentId, "uploading_assets", "info", line);
        },
      });

      if (deployCmd.code !== 0) {
        throw new Error(`ICP Mainnet deploy failed (exit ${deployCmd.code}): ${deployCmd.stderr.trim() || deployCmd.stdout.trim()}`);
      }

      const idRes = await runProcess("dfx", ["canister", "id", "site", "--network", "ic"], { cwd: dfxDir });
      mainnetCanisterId = idRes.stdout.trim();
      if (!mainnetCanisterId) throw new Error("Could not read deployed mainnet canister ID");

      liveUrl = `https://${mainnetCanisterId}.icp0.io`;
    }

    await sendLog(
      callbackBaseUrl,
      deploymentId,
      "committing",
      "success",
      `Deployed 100% On-Chain to ICP Mainnet! Canister: ${mainnetCanisterId} — Live URL: ${liveUrl}`,
      "live"
    );

    await flushLogBatch(deploymentId);
    await emitCallback(callbackBaseUrl, `/api/deployments/${deploymentId}/deploy-complete`, {
      canisterId: mainnetCanisterId,
      backendCanisterId: deployedBackendCanisterId,
      liveUrl,
      assetCount: collected.assets.length,
      totalBytes: collected.totalBytes,
      manifestHash: collected.manifestHash,
      cyclesFunded: input.cyclesQuoted ?? "1000000000000",
      backendCyclesFunded: deployedBackendCanisterId ? "1250000000000" : undefined,
      network: "ic",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await sendLog(callbackBaseUrl, deploymentId, "uploading_assets", "error", `On-chain deploy failed: ${message}`, "failed");
    await emitCallback(callbackBaseUrl, `/api/deployments/${deploymentId}/runner-events`, {
      phase: "uploading_assets",
      level: "error",
      message,
      status: "failed",
      errorSummary: message,
    });
  } finally {
    fs.rmSync(dfxDir, { recursive: true, force: true });
    fs.rmSync(jobDir, { recursive: true, force: true });
    fs.rmSync(path.join(ARTIFACTS_DIR, deploymentId), { recursive: true, force: true });
  }
}
