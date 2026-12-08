import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Actor, HttpAgent, type Identity } from "@icp-sdk/core/agent";
import { IDL } from "@icp-sdk/core/candid";

const DEFAULT_CHUNK_SIZE = 1_500_000; // 1.5 MB per chunk (well below 2 MB IC ingress limit)
const DEFAULT_CONCURRENCY = 4;

export const DEFAULT_IC_ASSETS_JSON5 = `[
  {
    "match": "**/*",
    "headers": {
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin"
    },
    "allow_raw_access": true
  }
]
`;

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".cjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".json5": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".wasm": "application/wasm",
  ".map": "application/json; charset=utf-8",
};

export interface LocalAssetEntry {
  key: string;
  filePath: string;
  contentType: string;
  size: number;
  sha256: Uint8Array;
  sha256Hex: string;
}

export interface RemoteAssetEntry {
  key: string;
  content_type: string;
  encodings: Array<{
    content_encoding: string;
    sha256: [] | [Uint8Array];
    length: bigint;
    modified: bigint;
  }>;
}

export interface AssetDiffResult {
  toUpload: LocalAssetEntry[];
  toDelete: string[];
  unchangedCount: number;
}

export interface AssetCanisterActor {
  list: (arg: Record<string, never>) => Promise<RemoteAssetEntry[]>;
  create_batch: (arg: Record<string, never>) => Promise<{ batch_id: bigint }>;
  create_chunk: (arg: {
    batch_id: bigint;
    content: Uint8Array;
  }) => Promise<{ chunk_id: bigint }>;
  commit_batch: (arg: {
    batch_id: bigint;
    operations: Array<Record<string, unknown>>;
  }) => Promise<void>;
}

const assetCanisterIdlFactory: IDL.InterfaceFactory = ({ IDL: idl }) => {
  const HeaderField = idl.Tuple(idl.Text, idl.Text);
  const CreateAssetArguments = idl.Record({
    key: idl.Text,
    content_type: idl.Text,
    max_age: idl.Opt(idl.Nat64),
    headers: idl.Opt(idl.Vec(HeaderField)),
    enable_aliasing: idl.Opt(idl.Bool),
    allow_raw_access: idl.Opt(idl.Bool),
  });
  const SetAssetContentArguments = idl.Record({
    key: idl.Text,
    content_encoding: idl.Text,
    chunk_ids: idl.Vec(idl.Nat),
    sha256: idl.Opt(idl.Vec(idl.Nat8)),
  });
  const DeleteAssetArguments = idl.Record({
    key: idl.Text,
  });
  const BatchOperationKind = idl.Variant({
    CreateAsset: CreateAssetArguments,
    SetAssetContent: SetAssetContentArguments,
    DeleteAsset: DeleteAssetArguments,
  });
  const CommitBatchArguments = idl.Record({
    batch_id: idl.Nat,
    operations: idl.Vec(BatchOperationKind),
  });
  const AssetEncodingDetails = idl.Record({
    content_encoding: idl.Text,
    sha256: idl.Opt(idl.Vec(idl.Nat8)),
    length: idl.Nat,
    modified: idl.Int,
  });
  const AssetDetails = idl.Record({
    key: idl.Text,
    content_type: idl.Text,
    encodings: idl.Vec(AssetEncodingDetails),
  });

  return idl.Service({
    list: idl.Func([idl.Record({})], [idl.Vec(AssetDetails)], ["query"]),
    create_batch: idl.Func(
      [idl.Record({})],
      [idl.Record({ batch_id: idl.Nat })],
      []
    ),
    create_chunk: idl.Func(
      [idl.Record({ batch_id: idl.Nat, content: idl.Vec(idl.Nat8) })],
      [idl.Record({ chunk_id: idl.Nat })],
      []
    ),
    commit_batch: idl.Func([CommitBatchArguments], [], []),
  });
};

export function guessContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] ?? "application/octet-stream";
}

export function ensureIcAssetsConfig(dirPath: string): boolean {
  const configPath = path.join(dirPath, ".ic-assets.json5");
  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, DEFAULT_IC_ASSETS_JSON5, "utf8");
    return true;
  }
  return false;
}

export function collectDirectoryAssets(dirPath: string): {
  assets: LocalAssetEntry[];
  totalBytes: number;
  manifestHash: string;
  injectedIcAssets: boolean;
} {
  if (!fs.existsSync(dirPath)) {
    throw new Error(`Build output directory does not exist: ${dirPath}`);
  }

  const injectedIcAssets = ensureIcAssetsConfig(dirPath);
  const assets: LocalAssetEntry[] = [];

  function walk(currentDir: string): void {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === ".git" || entry.name === "node_modules") continue;
        walk(fullPath);
      } else if (entry.isFile()) {
        const rel = path.relative(dirPath, fullPath).split(path.sep).join("/");
        const key = `/${rel}`;
        const buf = fs.readFileSync(fullPath);
        const sha = crypto.createHash("sha256").update(buf).digest();
        assets.push({
          key,
          filePath: fullPath,
          contentType: guessContentType(fullPath),
          size: buf.length,
          sha256: new Uint8Array(sha),
          sha256Hex: sha.toString("hex"),
        });
      }
    }
  }

  walk(dirPath);
  assets.sort((a, b) => a.key.localeCompare(b.key));

  const totalBytes = assets.reduce((sum, a) => sum + a.size, 0);
  const manifestHasher = crypto.createHash("sha256");
  for (const asset of assets) {
    manifestHasher.update(`${asset.key}:${asset.sha256Hex}\n`);
  }
  const manifestHash = manifestHasher.digest("hex");

  return {
    assets,
    totalBytes,
    manifestHash,
    injectedIcAssets,
  };
}

export function diffAssetManifest(
  localAssets: LocalAssetEntry[],
  remoteAssets: RemoteAssetEntry[]
): AssetDiffResult {
  const remoteMap = new Map<string, string | null>();
  for (const remote of remoteAssets) {
    const identityEncoding = remote.encodings.find(
      (e) => e.content_encoding === "identity"
    );
    const shaOpt = identityEncoding?.sha256;
    const firstSha = shaOpt && shaOpt.length > 0 ? shaOpt[0] : undefined;
    const hex = firstSha ? Buffer.from(firstSha).toString("hex") : null;
    remoteMap.set(remote.key, hex);
  }

  const localKeys = new Set<string>();
  const toUpload: LocalAssetEntry[] = [];
  let unchangedCount = 0;

  for (const local of localAssets) {
    localKeys.add(local.key);
    const remoteSha = remoteMap.get(local.key);
    if (remoteSha && remoteSha === local.sha256Hex) {
      unchangedCount++;
    } else {
      toUpload.push(local);
    }
  }

  const toDelete: string[] = [];
  for (const remoteKey of remoteMap.keys()) {
    if (!localKeys.has(remoteKey) && remoteKey !== "/.well-known/ic-domains") {
      toDelete.push(remoteKey);
    }
  }

  return {
    toUpload,
    toDelete,
    unchangedCount,
  };
}

export interface DeployProgressEvent {
  phase: "uploading_assets" | "committing";
  message: string;
  uploadedChunks?: number;
  totalChunks?: number;
  uploadedFiles?: number;
  totalFiles?: number;
}

export interface DeployDirectoryInput {
  canisterId: string;
  host: string;
  identity?: Identity;
  dirPath: string;
  chunkSizeBytes?: number;
  concurrency?: number;
  onProgress?: (event: DeployProgressEvent) => void;
  actorOverride?: AssetCanisterActor;
}

export interface DeployDirectoryResult {
  canisterId: string;
  assetCount: number;
  uploadedCount: number;
  unchangedCount: number;
  deletedCount: number;
  totalBytes: number;
  manifestHash: string;
  batchId: string;
  liveUrl: string;
}

export async function deployDirectoryToAssetCanister(
  input: DeployDirectoryInput
): Promise<DeployDirectoryResult> {
  const chunkSize = input.chunkSizeBytes ?? DEFAULT_CHUNK_SIZE;
  const concurrency = Math.max(1, input.concurrency ?? DEFAULT_CONCURRENCY);

  const { assets, totalBytes, manifestHash, injectedIcAssets } =
    collectDirectoryAssets(input.dirPath);

  if (injectedIcAssets) {
    input.onProgress?.({
      phase: "uploading_assets",
      message: "Auto-injected .ic-assets.json5 with recommended security headers.",
    });
  }

  let actor: AssetCanisterActor;
  if (input.actorOverride) {
    actor = input.actorOverride;
  } else {
    const isLocal =
      input.host.includes("127.0.0.1") ||
      input.host.includes("localhost") ||
      input.host.includes("host.docker.internal");
    const agent = await HttpAgent.create({
      host: input.host,
      identity: input.identity,
      shouldFetchRootKey: isLocal,
    });
    actor = Actor.createActor<AssetCanisterActor>(assetCanisterIdlFactory, {
      agent,
      canisterId: input.canisterId,
    });
  }

  const remoteAssets = await actor.list({});
  const diff = diffAssetManifest(assets, remoteAssets);

  input.onProgress?.({
    phase: "uploading_assets",
    message: `SHA-256 diff complete: ${diff.toUpload.length} to upload, ${diff.unchangedCount} unchanged, ${diff.toDelete.length} to delete.`,
  });

  const { batch_id } = await actor.create_batch({});

  // Prepare chunk upload jobs
  interface ChunkJob {
    assetKey: string;
    index: number;
    data: Uint8Array;
  }
  const chunkJobs: ChunkJob[] = [];
  const assetChunkCounts = new Map<string, number>();

  for (const asset of diff.toUpload) {
    const buf = fs.readFileSync(asset.filePath);
    if (buf.length === 0) {
      chunkJobs.push({ assetKey: asset.key, index: 0, data: new Uint8Array(0) });
      assetChunkCounts.set(asset.key, 1);
    } else {
      let idx = 0;
      for (let offset = 0; offset < buf.length; offset += chunkSize) {
        const slice = buf.subarray(offset, Math.min(offset + chunkSize, buf.length));
        chunkJobs.push({
          assetKey: asset.key,
          index: idx++,
          data: new Uint8Array(slice),
        });
      }
      assetChunkCounts.set(asset.key, idx);
    }
  }

  const chunkIdsByAsset = new Map<string, bigint[]>();
  for (const [key, count] of assetChunkCounts.entries()) {
    chunkIdsByAsset.set(key, new Array<bigint>(count));
  }

  let cursor = 0;
  let completedChunks = 0;
  const totalChunks = chunkJobs.length;

  async function worker(): Promise<void> {
    while (cursor < chunkJobs.length) {
      const currentIndex = cursor++;
      const job = chunkJobs[currentIndex];
      const { chunk_id } = await actor.create_chunk({
        batch_id,
        content: job.data,
      });
      const list = chunkIdsByAsset.get(job.assetKey);
      if (list) {
        list[job.index] = chunk_id;
      }
      completedChunks++;
      input.onProgress?.({
        phase: "uploading_assets",
        message: `Uploaded chunk ${completedChunks}/${totalChunks} (${job.assetKey})`,
        uploadedChunks: completedChunks,
        totalChunks,
      });
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, Math.max(1, chunkJobs.length)) },
    () => worker()
  );
  await Promise.all(workers);

  const operations: Array<Record<string, unknown>> = [];

  for (const asset of diff.toUpload) {
    operations.push({
      CreateAsset: {
        key: asset.key,
        content_type: asset.contentType,
        max_age: [],
        headers: [],
        enable_aliasing: [true],
        allow_raw_access: [true],
      },
    });
    operations.push({
      SetAssetContent: {
        key: asset.key,
        content_encoding: "identity",
        chunk_ids: chunkIdsByAsset.get(asset.key) ?? [],
        sha256: [asset.sha256],
      },
    });
  }

  for (const delKey of diff.toDelete) {
    operations.push({
      DeleteAsset: {
        key: delKey,
      },
    });
  }

  input.onProgress?.({
    phase: "committing",
    message: `Committing batch #${batch_id.toString()} with ${operations.length} operations to canister ${input.canisterId}...`,
  });

  await actor.commit_batch({
    batch_id,
    operations,
  });

  const isLocal =
    input.host.includes("127.0.0.1") || input.host.includes("localhost");
  const liveUrl = isLocal
    ? `http://${input.canisterId}.localhost:4943`
    : `https://${input.canisterId}.icp0.io`;

  return {
    canisterId: input.canisterId,
    assetCount: assets.length,
    uploadedCount: diff.toUpload.length,
    unchangedCount: diff.unchangedCount,
    deletedCount: diff.toDelete.length,
    totalBytes,
    manifestHash,
    batchId: batch_id.toString(),
    liveUrl,
  };
}
