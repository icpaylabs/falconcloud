import { NextResponse } from "next/server";
import { and, eq, getDb, projectCanisters, projects, settings } from "@falconcloud/db";

type CanisterAction =
  | "status"
  | "stop"
  | "start"
  | "topup"
  | "delete"
  | "add_controller"
  | "remove_controller"
  | "logs"
  | "snapshot_list"
  | "snapshot_create"
  | "snapshot_restore"
  | "snapshot_delete";

const VALID_ACTIONS = new Set<CanisterAction>([
  "status",
  "stop",
  "start",
  "topup",
  "delete",
  "add_controller",
  "remove_controller",
  "logs",
  "snapshot_list",
  "snapshot_create",
  "snapshot_restore",
  "snapshot_delete",
]);

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      action?: CanisterAction;
      canisterId?: string;
      cyclesAmount?: string;
      controllerPrincipal?: string;
      snapshotId?: string;
    };

    if (!body.action || !VALID_ACTIONS.has(body.action)) {
      return NextResponse.json(
        { ok: false, error: "Invalid canister action" },
        { status: 400 }
      );
    }

    const { db } = getDb();
    const project = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!project) {
      return NextResponse.json(
        { ok: false, error: "Project not found" },
        { status: 404 }
      );
    }

    const canisterRow = body.canisterId
      ? db
          .select()
          .from(projectCanisters)
          .where(
            and(
              eq(projectCanisters.projectId, id),
              eq(projectCanisters.canisterId, body.canisterId)
            )
          )
          .get()
      : db
          .select()
          .from(projectCanisters)
          .where(eq(projectCanisters.projectId, id))
          .get();

    if (!canisterRow) {
      return NextResponse.json(
        { ok: false, error: "Canister not found for this project" },
        { status: 404 }
      );
    }

    const runnerSetting = db
      .select()
      .from(settings)
      .where(eq(settings.key, "runner_url"))
      .get();
    const runnerUrl =
      runnerSetting?.value ||
      process.env.RUNNER_URL ||
      "http://127.0.0.1:4001";

    const runnerRes = await fetch(`${runnerUrl}/canister/manage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: body.action,
        canisterId: canisterRow.canisterId,
        network: canisterRow.network,
        cyclesAmount: body.cyclesAmount,
        controllerPrincipal: body.controllerPrincipal,
        snapshotId: body.snapshotId,
      }),
    });

    const data = (await runnerRes.json()) as {
      ok: boolean;
      error?: string;
      status?: string;
      cyclesBalance?: string | null;
      reclaimedCycles?: string | null;
      memorySize?: string | null;
      moduleHash?: string | null;
      controllers?: string[];
      snapshots?: Array<{ id: string; raw: string }>;
      logs?: string;
      raw?: string;
    };

    if (!runnerRes.ok || !data.ok) {
      return NextResponse.json(
        { ok: false, error: data.error || "Runner canister action failed" },
        { status: 400 }
      );
    }

    if (body.action === "delete") {
      db.delete(projectCanisters)
        .where(eq(projectCanisters.id, canisterRow.id))
        .run();
    } else {
      db.update(projectCanisters)
        .set({
          cyclesBalance: data.cyclesBalance ?? canisterRow.cyclesBalance,
          lastCheckedAt: new Date(),
        })
        .where(eq(projectCanisters.id, canisterRow.id))
        .run();
    }

    return NextResponse.json({
      ok: true,
      action: body.action,
      canisterId: canisterRow.canisterId,
      status: data.status ?? "Unknown",
      cyclesBalance: data.cyclesBalance ?? canisterRow.cyclesBalance,
      reclaimedCycles: data.reclaimedCycles ?? null,
      memorySize: data.memorySize ?? null,
      moduleHash: data.moduleHash ?? null,
      controllers: data.controllers ?? [],
      snapshots: data.snapshots ?? [],
      logs: data.logs ?? null,
      raw: data.raw ?? null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
