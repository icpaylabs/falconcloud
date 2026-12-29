import { NextResponse } from "next/server";
import {
  deployments,
  eq,
  getDb,
  paymentIntents,
  projectCanisters,
  projects,
} from "@falconcloud/db";
import { formatE8sToIcp } from "@falconcloud/icp-deployer";
import { appendDeploymentLog, getOperatorSettings } from "@/lib/server";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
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

    const project = db
      .select()
      .from(projects)
      .where(eq(projects.id, deployment.projectId))
      .get();

    const paymentIntent =
      db
        .select()
        .from(paymentIntents)
        .where(eq(paymentIntents.deploymentId, deployment.id))
        .get() ?? null;

    const canister =
      db
        .select()
        .from(projectCanisters)
        .where(eq(projectCanisters.projectId, deployment.projectId))
        .get() ?? null;

    const op = getOperatorSettings();

    let operatorCyclesTc: string | null = null;
    if (deployment.status === "awaiting_payment") {
      try {
        const balRes = await fetch(
          `${op.runner_url.replace(/\/$/, "")}/cycles/balance`,
          { signal: AbortSignal.timeout(2500) }
        );
        if (balRes.ok) {
          const balJson = (await balRes.json()) as {
            ok?: boolean;
            tc?: number | string | null;
            tCycles?: string | null;
          };
          if (balJson.ok) {
            if (typeof balJson.tc === "number" || typeof balJson.tc === "string") {
              operatorCyclesTc = String(balJson.tc);
            } else if (balJson.tCycles) {
              operatorCyclesTc = balJson.tCycles;
            }
          }
        }
      } catch {
        operatorCyclesTc = null;
      }
    }

    const deployTarget = project?.deployTarget ?? "frontend";
    const quoteBreakdown =
      deployTarget === "fullstack"
        ? "Full-Stack (Frontend + Backend)"
        : deployTarget === "backend"
          ? "Backend Only (Motoko Canister)"
          : "Frontend Only (Asset Canister)";

    const enrichedPayment = paymentIntent
      ? {
          ...paymentIntent,
          expectedIcp: formatE8sToIcp(BigInt(paymentIntent.expectedE8s)),
          paidIcp: formatE8sToIcp(BigInt(paymentIntent.paidE8s)),
          operatorPrincipal: op.operator_principal,
          ledgerCanisterId: op.ledger_canister_id,
          deployTarget,
          quoteBreakdown,
          // Raw 64-char ICP Account ID hex — natively scannable by NNS, Plug, OISY, Binance & exchanges
          qrPayload: paymentIntent.accountIdHex,
        }
      : null;

    return NextResponse.json({
      ok: true,
      deployment,
      project,
      paymentIntent: enrichedPayment,
      canister,
      operatorCyclesTc,
      allowTestPayment:
        process.env.FALCONCLOUD_ALLOW_TEST_PAYMENT === "true" ||
        process.env.NODE_ENV !== "production",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as { action?: string };
    if (body.action !== "cancel") {
      return NextResponse.json(
        { ok: false, error: "Unsupported action" },
        { status: 400 }
      );
    }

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

    if (
      ["live", "failed", "expired", "cancelled"].includes(deployment.status)
    ) {
      return NextResponse.json(
        { ok: false, error: `Deployment is already ${deployment.status}` },
        { status: 400 }
      );
    }

    db.update(deployments)
      .set({
        status: "cancelled",
        errorSummary: "Cancelled by user",
      })
      .where(eq(deployments.id, id))
      .run();

    db.update(paymentIntents)
      .set({ status: "expired" })
      .where(eq(paymentIntents.deploymentId, id))
      .run();

    appendDeploymentLog({
      deploymentId: id,
      phase: deployment.status,
      level: "warn",
      message: "Deployment cancelled by user.",
    });

    const op = getOperatorSettings();
    const runnerUrl = op.runner_url.replace(/\/$/, "");
    void fetch(`${runnerUrl}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deploymentId: id }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => undefined);

    const updated = db
      .select()
      .from(deployments)
      .where(eq(deployments.id, id))
      .get();

    return NextResponse.json({ ok: true, deployment: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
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

    if (!["cancelled", "failed", "expired"].includes(deployment.status)) {
      return NextResponse.json(
        {
          ok: false,
          error: "Only cancelled, failed, or expired deployments can be deleted.",
        },
        { status: 400 }
      );
    }

    const op = getOperatorSettings();
    const runnerUrl = op.runner_url.replace(/\/$/, "");
    void fetch(`${runnerUrl}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deploymentId: id }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => undefined);

    db.delete(deployments).where(eq(deployments.id, id)).run();

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
