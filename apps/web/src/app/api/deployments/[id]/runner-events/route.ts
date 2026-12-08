import { NextResponse } from "next/server";
import {
  deployments,
  eq,
  getDb,
  type DeploymentStatus,
} from "@falconcloud/db";
import { appendDeploymentLog } from "@/lib/server";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      phase?: string;
      level?: string;
      message?: string;
      status?: DeploymentStatus;
      errorSummary?: string;
      events?: Array<{
        phase?: string;
        level?: string;
        message?: string;
        status?: DeploymentStatus;
        errorSummary?: string;
      }>;
    };

    const { db } = getDb();
    const existing = db
      .select()
      .from(deployments)
      .where(eq(deployments.id, id))
      .get();

    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Deployment not found" },
        { status: 404 }
      );
    }

    const items = Array.isArray(body.events) && body.events.length > 0
      ? body.events
      : [body];

    let latestStatus: DeploymentStatus | undefined;
    let latestError: string | undefined;

    for (const item of items) {
      if (item.message) {
        appendDeploymentLog({
          deploymentId: id,
          phase: item.phase ?? existing.status,
          level: item.level ?? "info",
          message: item.message,
        });
      }
      if (item.status) latestStatus = item.status;
      if (item.errorSummary) latestError = item.errorSummary;
    }

    if (latestStatus || latestError) {
      const updates: Partial<typeof deployments.$inferInsert> = {};
      if (latestStatus) updates.status = latestStatus;
      if (latestError) updates.errorSummary = latestError;
      if (latestStatus === "failed" || latestStatus === "cancelled") {
        updates.completedAt = new Date();
        updates.durationMs = Date.now() - existing.createdAt.getTime();
      }
      db.update(deployments).set(updates).where(eq(deployments.id, id)).run();
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
