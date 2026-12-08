import { NextResponse } from "next/server";
import {
  and,
  deployments,
  eq,
  getDb,
  projectCanisters,
} from "@falconcloud/db";
import { generateId } from "@/lib/server";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      canisterId?: string;
      liveUrl?: string;
      assetCount?: number;
      totalBytes?: number;
      manifestHash?: string;
      cyclesFunded?: string;
      network?: string;
    };

    const { db } = getDb();
    const deployment = db
      .select()
      .from(deployments)
      .where(eq(deployments.id, id))
      .get();

    if (!deployment) {
      return NextResponse.json(
        { ok: false, error: "Deployment not found" },
        { status: 404 }
      );
    }

    const now = new Date();
    const durationMs = now.getTime() - deployment.createdAt.getTime();

    db.update(deployments)
      .set({
        status: "live",
        liveUrl: body.liveUrl ?? deployment.liveUrl,
        assetCount: body.assetCount ?? deployment.assetCount,
        totalBytes: body.totalBytes ?? deployment.totalBytes,
        manifestHash: body.manifestHash ?? deployment.manifestHash,
        durationMs,
        completedAt: now,
      })
      .where(eq(deployments.id, id))
      .run();

    if (body.canisterId) {
      const network = body.network ?? "ic";
      const existing = db
        .select()
        .from(projectCanisters)
        .where(
          and(
            eq(projectCanisters.canisterId, body.canisterId),
            eq(projectCanisters.network, network)
          )
        )
        .get();

      if (existing) {
        db.update(projectCanisters)
          .set({
            cyclesBalance: body.cyclesFunded ?? existing.cyclesBalance,
            lastCheckedAt: now,
          })
          .where(eq(projectCanisters.id, existing.id))
          .run();
      } else {
        db.insert(projectCanisters)
          .values({
            id: generateId("can"),
            projectId: deployment.projectId,
            canisterId: body.canisterId,
            canisterType: "asset",
            network,
            cyclesBalance: body.cyclesFunded ?? "1500000000000",
            lastCheckedAt: now,
          })
          .run();
      }
    }

    return NextResponse.json({ ok: true, status: "live", durationMs });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
