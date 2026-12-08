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

    if (body.message) {
      appendDeploymentLog({
        deploymentId: id,
        phase: body.phase ?? existing.status,
        level: body.level ?? "info",
        message: body.message,
      });
    }

    if (body.status || body.errorSummary) {
      const updates: Partial<typeof deployments.$inferInsert> = {};
      if (body.status) updates.status = body.status;
      if (body.errorSummary) updates.errorSummary = body.errorSummary;
      if (body.status === "failed" || body.status === "cancelled") {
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
