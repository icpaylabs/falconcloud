import { NextResponse } from "next/server";
import {
  and,
  deployments,
  eq,
  getDb,
  paymentIntents,
  projectCanisters,
} from "@falconcloud/db";
import {
  deriveSubaccount,
  fetchLiveIcpCyclesRate,
  quoteDeploymentCost,
  subaccountToAccountId,
  subaccountToHex,
} from "@falconcloud/icp-deployer";
import {
  appendDeploymentLog,
  generateId,
  getOperatorSettings,
} from "@/lib/server";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      commitSha?: string;
      assetCount?: number;
      totalBytes?: number;
      manifestHash?: string;
      hasBackend?: boolean;
      hasFrontend?: boolean;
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

    const op = getOperatorSettings();
    if (!op.operator_principal || op.operator_principal === "2vxsx-fae") {
      return NextResponse.json(
        {
          ok: false,
          error:
            "operator_principal is not configured (cannot use anonymous 2vxsx-fae). Set your real ICP principal in /settings.",
        },
        { status: 400 }
      );
    }
    // Fetch LIVE on-chain ICP -> Cycles rate from the Cycles Minting Canister (no hardcoded rate!)
    let liveRateIcpPerTc = Number(op.icp_per_tcycles_rate || "0.82");
    let rateSourceLabel = "fallback";
    try {
      const liveRate = await fetchLiveIcpCyclesRate({ host: op.ic_host });
      liveRateIcpPerTc = liveRate.icpPerTcycles;
      rateSourceLabel = `live CMC (1 ICP = ${liveRate.tcyclesPerIcp.toFixed(4)} TC, 1 TC = ${liveRate.icpPerTcycles.toFixed(4)} ICP)`;
    } catch {
      rateSourceLabel = `configured fallback (${liveRateIcpPerTc.toFixed(4)} ICP / TC)`;
    }

    // Check if project already has mainnet canisters (upgrades need far fewer cycles than fresh creation)
    const mainnetCanisters = db
      .select()
      .from(projectCanisters)
      .where(
        and(
          eq(projectCanisters.projectId, deployment.projectId),
          eq(projectCanisters.network, "ic")
        )
      )
      .all();

    const existingAsset = mainnetCanisters.find((c) => c.canisterType !== "backend");
    const existingBackend = mainnetCanisters.find((c) => c.canisterType === "backend");

    // Fresh canister needs >= 1.25 TC; upgrade needs >= 0.35 TC
    const frontendTcycles = body.hasFrontend === false ? 0 : existingAsset ? 0.35 : 1.25;
    const backendTcycles = body.hasBackend ? (existingBackend ? 0.35 : 1.25) : 0;
    const targetTcycles = Math.max(0.35, frontendTcycles + backendTcycles);

    const quote = quoteDeploymentCost({
      totalBytes: body.totalBytes ?? 0,
      assetCount: body.assetCount ?? 0,
      icpPerTcyclesRate: liveRateIcpPerTc,
      targetTcycles,
    });

    const existingIntent = db
      .select()
      .from(paymentIntents)
      .where(eq(paymentIntents.deploymentId, id))
      .get();

    let intentRecord = existingIntent;
    if (!intentRecord) {
      const paymentIntentId = generateId("pi");
      const subaccount = deriveSubaccount(paymentIntentId);
      const subaccountHex = subaccountToHex(subaccount);
      const accountIdHex = subaccountToAccountId(
        op.operator_principal,
        subaccount
      );
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 60 * 1000); // 30 minutes

      intentRecord = {
        id: paymentIntentId,
        deploymentId: id,
        subaccountHex,
        accountIdHex,
        expectedE8s: quote.expectedE8s.toString(),
        paidE8s: "0",
        cyclesQuoted: quote.cyclesQuoted.toString(),
        status: "awaiting_payment",
        expiresAt,
        paidAt: null,
        createdAt: now,
      };
      db.insert(paymentIntents).values(intentRecord).run();
    }

    db.update(deployments)
      .set({
        commitSha: body.commitSha ?? deployment.commitSha,
        assetCount: body.assetCount ?? 0,
        totalBytes: body.totalBytes ?? 0,
        manifestHash: body.manifestHash ?? null,
        status: "awaiting_payment",
      })
      .where(eq(deployments.id, id))
      .run();

    appendDeploymentLog({
      deploymentId: id,
      phase: "awaiting_payment",
      level: "info",
      message: `Build ready! Rate: ${rateSourceLabel}. Quoted ${quote.expectedIcp} ICP (${quote.expectedE8s.toString()} e8s) for ${quote.tcyclesFormatted} cycles. Awaiting ICP payment to Account ID ${intentRecord.accountIdHex.slice(0, 16)}...`,
    });

    return NextResponse.json({ ok: true, paymentIntent: intentRecord });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
