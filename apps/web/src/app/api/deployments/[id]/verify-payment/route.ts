import { NextResponse } from "next/server";
import {
  deployments,
  eq,
  getDb,
  paymentIntents,
  projectCanisters,
  projects,
} from "@falconcloud/db";
import {
  evaluatePaymentTransition,
  hexToSubaccount,
  verifyIcpLedgerBalance,
} from "@falconcloud/icp-deployer";
import {
  appendDeploymentLog,
  getCallbackBaseUrl,
  getOperatorSettings,
} from "@/lib/server";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    let body: { useOperatorCycles?: boolean } = {};
    try {
      body = (await req.json()) as {
        useOperatorCycles?: boolean;
      };
    } catch {
      // optional JSON body
    }

    const { db, sqlite } = getDb();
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

    const intent = db
      .select()
      .from(paymentIntents)
      .where(eq(paymentIntents.deploymentId, id))
      .get();

    if (!intent) {
      return NextResponse.json(
        { ok: false, error: "Payment intent has not been created yet" },
        { status: 400 }
      );
    }

    if (intent.status === "paid") {
      return NextResponse.json({
        ok: true,
        verified: true,
        alreadyPaid: true,
        status: "paid",
        paidE8s: intent.paidE8s,
      });
    }

    // Atomic claim: awaiting_payment -> verifying (idempotent guard against concurrent clicks)
    const claimTx = sqlite.transaction(() => {
      const current = sqlite
        .prepare(
          `SELECT status, expires_at FROM payment_intents WHERE id = ?`
        )
        .get(intent.id) as { status: string; expires_at: number } | undefined;

      if (!current) return { claimed: false, reason: "missing" };
      if (current.status === "paid") return { claimed: false, reason: "paid" };
      if (current.status === "verifying")
        return { claimed: false, reason: "verifying" };
      if (current.status === "expired" || Date.now() > current.expires_at) {
        sqlite
          .prepare(`UPDATE payment_intents SET status = 'expired' WHERE id = ?`)
          .run(intent.id);
        sqlite
          .prepare(`UPDATE deployments SET status = 'expired' WHERE id = ?`)
          .run(id);
        return { claimed: false, reason: "expired" };
      }

      const res = sqlite
        .prepare(
          `UPDATE payment_intents SET status = 'verifying' WHERE id = ? AND status = 'awaiting_payment'`
        )
        .run(intent.id);
      return { claimed: res.changes === 1, reason: res.changes === 1 ? "ok" : "race" };
    });

    const claim = claimTx();
    if (!claim.claimed) {
      if (claim.reason === "paid") {
        return NextResponse.json({
          ok: true,
          verified: true,
          alreadyPaid: true,
          status: "paid",
        });
      }
      if (claim.reason === "expired") {
        return NextResponse.json(
          { ok: false, verified: false, status: "expired", error: "Payment window expired" },
          { status: 410 }
        );
      }
      return NextResponse.json({
        ok: true,
        verified: false,
        status: "verifying",
        message: "Payment verification already in progress",
      });
    }

    const op = getOperatorSettings();
    const expectedE8s = BigInt(intent.expectedE8s);

    let observedE8s = 0n;
    let ledgerError: string | null = null;

    if (body.useOperatorCycles) {
      observedE8s = expectedE8s;
      appendDeploymentLog({
        deploymentId: id,
        phase: "verifying_payment",
        level: "info",
        message:
          "Using operator ICP Mainnet balance / Cycles Ledger to convert cycles and deploy real .icp0.io canister...",
      });
    } else {
      try {
        const balanceRes = await verifyIcpLedgerBalance({
          host: op.ic_host,
          ledgerCanisterId: op.ledger_canister_id,
          ownerPrincipal: op.operator_principal,
          subaccount: hexToSubaccount(intent.subaccountHex),
        });
        observedE8s = balanceRes.balanceE8s;
      } catch (err) {
        ledgerError = err instanceof Error ? err.message : String(err);
      }
    }

    const decision = evaluatePaymentTransition({
      currentStatus: "awaiting_payment",
      observedE8s,
      expectedE8s,
      expiresAtMs: intent.expiresAt.getTime(),
    });

    if (decision.action !== "mark_paid") {
      // Revert back to awaiting_payment so user or 3s poll can retry
      sqlite
        .prepare(
          `UPDATE payment_intents SET status = 'awaiting_payment', paid_e8s = ? WHERE id = ? AND status = 'verifying'`
        )
        .run(observedE8s.toString(), intent.id);

      return NextResponse.json({
        ok: true,
        verified: false,
        status: "awaiting_payment",
        observedE8s: observedE8s.toString(),
        expectedE8s: expectedE8s.toString(),
        remainingE8s:
          expectedE8s > observedE8s ? (expectedE8s - observedE8s).toString() : "0",
        ledgerError,
      });
    }

    // Atomic transition: verifying -> paid
    const nowMs = Date.now();
    const finalizeTx = sqlite.transaction(() => {
      const res = sqlite
        .prepare(
          `UPDATE payment_intents SET status = 'paid', paid_e8s = ?, paid_at = ? WHERE id = ? AND status = 'verifying'`
        )
        .run(observedE8s.toString(), nowMs, intent.id);

      if (res.changes === 1) {
        sqlite
          .prepare(
            `UPDATE deployments SET status = 'provisioning_canister' WHERE id = ?`
          )
          .run(id);
      }
      return res.changes === 1;
    });

    const markedPaid = finalizeTx();
    if (!markedPaid) {
      return NextResponse.json({
        ok: true,
        verified: true,
        alreadyPaid: true,
        status: "paid",
      });
    }

    appendDeploymentLog({
      deploymentId: id,
      phase: "verifying_payment",
      level: "success",
      message: `ICP payment verified (${observedE8s.toString()} e8s >= ${expectedE8s.toString()} e8s). Auto-continuing on-chain Asset Canister deployment...`,
    });

    const project = db
      .select({ deployTarget: projects.deployTarget })
      .from(projects)
      .where(eq(projects.id, deployment.projectId))
      .get();

    const projectIcCanisters = db
      .select()
      .from(projectCanisters)
      .where(eq(projectCanisters.projectId, deployment.projectId))
      .all()
      .filter((c) => c.network === "ic");

    const existingAsset = projectIcCanisters.find((c) => c.canisterType !== "backend");
    const existingBackend = projectIcCanisters.find((c) => c.canisterType === "backend");

    const runnerUrl = op.runner_url.replace(/\/$/, "");
    const callbackBaseUrl = getCallbackBaseUrl(req.url);

    const deployRes = await fetch(`${runnerUrl}/deploy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deploymentId: id,
        deployTarget: project?.deployTarget ?? "frontend",
        canisterId: existingAsset?.canisterId,
        backendCanisterId: existingBackend?.canisterId,
        icHost: op.ic_host,
        manifestHash: deployment.manifestHash,
        cyclesQuoted: intent.cyclesQuoted,
        subaccountHex: body.useOperatorCycles ? undefined : intent.subaccountHex,
        expectedIcp: (Number(expectedE8s) / 1e8).toFixed(4),
        callbackBaseUrl,
        simulateOnChain: false,
      }),
    });

    if (!deployRes.ok) {
      const errText = await deployRes.text();
      appendDeploymentLog({
        deploymentId: id,
        phase: "provisioning_canister",
        level: "error",
        message: `Failed to trigger runner deploy: ${errText}`,
      });
      return NextResponse.json(
        { ok: false, verified: true, error: `Runner deploy trigger failed: ${errText}` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      verified: true,
      status: "paid",
      paidE8s: observedE8s.toString(),
      deploymentStatus: "provisioning_canister",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
