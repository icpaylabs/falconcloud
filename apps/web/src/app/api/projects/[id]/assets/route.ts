import { NextResponse } from "next/server";
import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import { IDL } from "@icp-sdk/core/candid";
import { and, eq, getDb, projectCanisters, projects } from "@falconcloud/db";
import { loadIcpCliIdentity } from "@falconcloud/icp-deployer";
import { getOperatorSettings } from "@/lib/server";

interface RemoteAssetEntry {
  key: string;
  content_type: string;
  encodings: Array<{
    content_encoding: string;
    sha256: [] | [Uint8Array];
    length: bigint;
  }>;
}

interface AssetActor {
  list: (arg: Record<string, never>) => Promise<RemoteAssetEntry[]>;
  create_batch: (arg: Record<string, never>) => Promise<{ batch_id: bigint }>;
  commit_batch: (arg: {
    batch_id: bigint;
    operations: Array<{ DeleteAsset: { key: string } }>;
  }) => Promise<void>;
}

const assetIdlFactory: IDL.InterfaceFactory = ({ IDL: idl }) => {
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
  const DeleteAssetArguments = idl.Record({ key: idl.Text });
  const BatchOperationKind = idl.Variant({
    DeleteAsset: DeleteAssetArguments,
  });
  const CommitBatchArguments = idl.Record({
    batch_id: idl.Nat,
    operations: idl.Vec(BatchOperationKind),
  });
  return idl.Service({
    list: idl.Func([idl.Record({})], [idl.Vec(AssetDetails)], ["query"]),
    create_batch: idl.Func(
      [idl.Record({})],
      [idl.Record({ batch_id: idl.Nat })],
      []
    ),
    commit_batch: idl.Func([CommitBatchArguments], [], []),
  });
};

function getFrontendCanister(projectId: string, requestedCanisterId?: string | null) {
  const { db } = getDb();
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return { project: null, canister: null };

  const canisters = db
    .select()
    .from(projectCanisters)
    .where(eq(projectCanisters.projectId, projectId))
    .all();

  const canister = requestedCanisterId
    ? canisters.find((c) => c.canisterId === requestedCanisterId) ?? null
    : canisters.find((c) => c.canisterType !== "backend") ?? null;

  return { project, canister };
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const { project, canister } = getFrontendCanister(
      id,
      url.searchParams.get("canisterId")
    );

    if (!project) {
      return NextResponse.json(
        { ok: false, error: "Project not found" },
        { status: 404 }
      );
    }
    if (!canister) {
      return NextResponse.json({
        ok: true,
        canisterId: null,
        assets: [],
        totalBytes: 0,
      });
    }

    const op = getOperatorSettings();
    const host = op.ic_host || "https://icp-api.io";
    const agent = await HttpAgent.create({ host });
    const actor = Actor.createActor<AssetActor>(assetIdlFactory, {
      agent,
      canisterId: canister.canisterId,
    });

    const rawAssets = await actor.list({});
    const assets = rawAssets
      .map((a) => {
        const enc =
          a.encodings.find((e) => e.content_encoding === "identity") ??
          a.encodings[0];
        const shaOpt = enc?.sha256;
        const firstSha = shaOpt && shaOpt.length > 0 ? shaOpt[0] : undefined;
        return {
          key: a.key,
          contentType: a.content_type,
          size: enc ? Number(enc.length) : 0,
          sha256Hex: firstSha ? Buffer.from(firstSha).toString("hex") : null,
        };
      })
      .sort((a, b) => a.key.localeCompare(b.key));

    const totalBytes = assets.reduce((sum, item) => sum + item.size, 0);

    return NextResponse.json({
      ok: true,
      canisterId: canister.canisterId,
      network: canister.network,
      assets,
      totalBytes,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const key = url.searchParams.get("key")?.trim();
    const canisterIdParam = url.searchParams.get("canisterId");

    if (!key) {
      return NextResponse.json(
        { ok: false, error: "Asset key is required" },
        { status: 400 }
      );
    }

    const { db } = getDb();
    const canister = canisterIdParam
      ? db
          .select()
          .from(projectCanisters)
          .where(
            and(
              eq(projectCanisters.projectId, id),
              eq(projectCanisters.canisterId, canisterIdParam)
            )
          )
          .get()
      : db
          .select()
          .from(projectCanisters)
          .where(eq(projectCanisters.projectId, id))
          .all()
          .find((c) => c.canisterType !== "backend");

    if (!canister) {
      return NextResponse.json(
        { ok: false, error: "Asset canister not found" },
        { status: 404 }
      );
    }

    const identity = loadIcpCliIdentity();
    if (!identity) {
      return NextResponse.json(
        { ok: false, error: "No active icp-cli controller identity found" },
        { status: 400 }
      );
    }

    const op = getOperatorSettings();
    const agent = await HttpAgent.create({
      host: op.ic_host || "https://icp-api.io",
      identity,
    });
    const actor = Actor.createActor<AssetActor>(assetIdlFactory, {
      agent,
      canisterId: canister.canisterId,
    });

    const { batch_id } = await actor.create_batch({});
    await actor.commit_batch({
      batch_id,
      operations: [{ DeleteAsset: { key } }],
    });

    return NextResponse.json({ ok: true, deletedKey: key });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
