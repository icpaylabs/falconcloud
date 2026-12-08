import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  collectDirectoryAssets,
  deployDirectoryToAssetCanister,
  deriveSubaccount,
  diffAssetManifest,
  evaluatePaymentTransition,
  hexToSubaccount,
  quoteDeploymentCost,
  subaccountToAccountId,
  subaccountToHex,
  verifyIcpLedgerBalance,
  type AssetCanisterActor,
  type RemoteAssetEntry,
} from "../index.js";

const tempDirs: string[] = [];

function createTempDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "falconcloud-assets-"));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("subaccount & Account ID derivation", () => {
  it("matches the canonical ICP Account ID for anonymous principal 2vxsx-fae and zero subaccount", () => {
    const zeroSub = new Uint8Array(32);
    const accountId = subaccountToAccountId("2vxsx-fae", zeroSub);
    expect(accountId).toBe(
      "1c7a48ba6a562aa9eaa2481a9049cdf0433b9738c992d698c31d8abf89cadc79"
    );
  });

  it("derives unique deterministic 32-byte subaccounts per paymentIntentId", () => {
    const subA1 = deriveSubaccount("pi_deploy_001");
    const subA2 = deriveSubaccount("pi_deploy_001");
    const subB = deriveSubaccount("pi_deploy_002");

    expect(subA1).toHaveLength(32);
    expect(subaccountToHex(subA1)).toBe(subaccountToHex(subA2));
    expect(subaccountToHex(subA1)).not.toBe(subaccountToHex(subB));
    expect(hexToSubaccount(subaccountToHex(subA1))).toEqual(subA1);

    const accA = subaccountToAccountId("2vxsx-fae", subA1);
    const accB = subaccountToAccountId("2vxsx-fae", subB);
    expect(accA).toHaveLength(64);
    expect(accA).not.toBe(accB);
  });

  it("quotes deployment ICP and cycles accurately", () => {
    const quote = quoteDeploymentCost({
      totalBytes: 2 * 1024 * 1024,
      assetCount: 12,
      baseDeployFeeE8s: 25_000_000n,
      icpPerTcyclesRate: 0.2,
    });
    expect(quote.expectedE8s).toBe(25_000_000n);
    expect(quote.expectedIcp).toBe("0.2500");
    expect(quote.cyclesQuoted).toBeGreaterThanOrEqual(1_000_000_000_000n);
  });
});

describe("idempotent payment verification", () => {
  it("prevents duplicate deploys on concurrent or repeated clicks", () => {
    const future = Date.now() + 60_000;

    // First valid payment -> triggers deploy
    const first = evaluatePaymentTransition({
      currentStatus: "awaiting_payment",
      observedE8s: 25_000_000n,
      expectedE8s: 25_000_000n,
      expiresAtMs: future,
    });
    expect(first.action).toBe("mark_paid");
    expect(first.shouldTriggerDeploy).toBe(true);

    // Concurrent click while verifying -> does NOT trigger deploy
    const concurrent = evaluatePaymentTransition({
      currentStatus: "verifying",
      observedE8s: 25_000_000n,
      expectedE8s: 25_000_000n,
      expiresAtMs: future,
    });
    expect(concurrent.action).toBe("in_progress");
    expect(concurrent.shouldTriggerDeploy).toBe(false);

    // Repeated click after paid -> does NOT trigger deploy
    const repeat = evaluatePaymentTransition({
      currentStatus: "paid",
      observedE8s: 25_000_000n,
      expectedE8s: 25_000_000n,
      expiresAtMs: future,
    });
    expect(repeat.action).toBe("already_paid");
    expect(repeat.shouldTriggerDeploy).toBe(false);

    // Underpaid -> stays pending
    const underpaid = evaluatePaymentTransition({
      currentStatus: "awaiting_payment",
      observedE8s: 10_000_000n,
      expectedE8s: 25_000_000n,
      expiresAtMs: future,
    });
    expect(underpaid.action).toBe("pending");
    expect(underpaid.shouldTriggerDeploy).toBe(false);
  });

  it("queries ledger balance via verifyIcpLedgerBalance", async () => {
    const sub = deriveSubaccount("pi_ledger_test");
    const res = await verifyIcpLedgerBalance({
      ownerPrincipal: "2vxsx-fae",
      subaccount: sub,
      balanceReader: async () => 30_000_000n,
    });
    expect(res.balanceE8s).toBe(30_000_000n);
    expect(res.ledgerCanisterId).toBe("ryjl3-tyaaa-aaaaa-aaaba-cai");
  });
});

describe("Asset Canister batch diffing & uploader", () => {
  it("auto-injects .ic-assets.json5, diffs SHA-256, and executes create_batch -> create_chunk -> commit_batch", async () => {
    const dir = createTempDir({
      "index.html": "<!doctype html><h1>FalconCloud On-Chain</h1>",
      "assets/app.js": "console.log('hello icp');",
    });

    const collected = collectDirectoryAssets(dir);
    expect(collected.injectedIcAssets).toBe(true);
    expect(collected.assets.map((a) => a.key)).toContain("/.ic-assets.json5");
    expect(collected.assets.map((a) => a.key)).toContain("/index.html");

    const indexAsset = collected.assets.find((a) => a.key === "/index.html")!;
    const remote: RemoteAssetEntry[] = [
      {
        key: "/index.html",
        content_type: "text/html; charset=utf-8",
        encodings: [
          {
            content_encoding: "identity",
            sha256: [indexAsset.sha256],
            length: BigInt(indexAsset.size),
            modified: 0n,
          },
        ],
      },
      {
        key: "/stale.js",
        content_type: "application/javascript",
        encodings: [],
      },
    ];

    const diff = diffAssetManifest(collected.assets, remote);
    expect(diff.unchangedCount).toBe(1);
    expect(diff.toDelete).toEqual(["/stale.js"]);
    expect(diff.toUpload.map((a) => a.key)).not.toContain("/index.html");
    expect(diff.toUpload.map((a) => a.key)).toContain("/assets/app.js");

    let createdBatch = false;
    let chunkCount = 0;
    let committedOps: Array<Record<string, unknown>> = [];

    const mockActor: AssetCanisterActor = {
      list: async () => remote,
      create_batch: async () => {
        createdBatch = true;
        return { batch_id: 7n };
      },
      create_chunk: async () => {
        chunkCount++;
        return { chunk_id: BigInt(chunkCount) };
      },
      commit_batch: async ({ operations }) => {
        committedOps = operations;
      },
    };

    const result = await deployDirectoryToAssetCanister({
      canisterId: "rrkah-fqaaa-aaaaa-aaaaq-cai",
      host: "https://icp-api.io",
      dirPath: dir,
      chunkSizeBytes: 16,
      actorOverride: mockActor,
    });

    expect(createdBatch).toBe(true);
    expect(chunkCount).toBeGreaterThan(0);
    expect(result.unchangedCount).toBe(1);
    expect(result.deletedCount).toBe(1);
    expect(result.batchId).toBe("7");
    expect(result.liveUrl).toBe("https://rrkah-fqaaa-aaaaa-aaaaq-cai.icp0.io");
    expect(committedOps.some((op) => "DeleteAsset" in op)).toBe(true);
    expect(committedOps.some((op) => "CreateAsset" in op)).toBe(true);
    expect(committedOps.some((op) => "SetAssetContent" in op)).toBe(true);
  });
});
