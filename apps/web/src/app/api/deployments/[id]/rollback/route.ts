import { NextResponse } from "next/server";
import { deployments, eq, getDb, projectCanisters } from "@falconcloud/db";
import {
  appendDeploymentLog,
  generateId,
  getCallbackBaseUrl,
  getOperatorSettings,
} from "@/lib/server";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { db } = getDb();

    const target = db
      .select()
      .from(deployments)
      .where(eq(deployments.id, id))
      .get();

    if (!target) {
      return NextResponse.json(
        { ok: false, error: "Source deployment not found" },
        { status: 404 }
      );
    }

    if (!target.manifestHash) {
      return NextResponse.json(
        {
          ok: false,
          error: "This deployment has no cached manifestHash to roll back to",
        },
        { status: 400 }
      );
    }

    const newDeploymentId = generateId("dep");
    const now = new Date();
    const record = {
      id: newDeploymentId,
      projectId: target.projectId,
      commitSha: target.commitSha,
      branch: target.branch,
      status: "uploading_assets" as const,
      assetCount: target.assetCount,
      totalBytes: target.totalBytes,
      manifestHash: target.manifestHash,
      durationMs: null,
      liveUrl: null,
      errorSummary: null,
      createdAt: now,
      completedAt: null,
    };

    db.insert(deployments).values(record).run();

    appendDeploymentLog({
      deploymentId: newDeploymentId,
      phase: "uploading_assets",
      level: "info",
      message: `Initiating 1-click rollback to deployment ${target.id} (manifest ${target.manifestHash.slice(0, 12)})...`,
    });

    const canister = db
      .select()
      .from(projectCanisters)
      .where(eq(projectCanisters.projectId, target.projectId))
      .get();

    const op = getOperatorSettings();
    const runnerUrl = op.runner_url.replace(/\/$/, "");
    const callbackBaseUrl = getCallbackBaseUrl(req.url);

    const res = await fetch(`${runnerUrl}/deploy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deploymentId: newDeploymentId,
        canisterId: canister?.canisterId,
        icHost: op.ic_host,
        manifestHash: target.manifestHash,
        callbackBaseUrl,
        simulateOnChain: canister?.network === "local-preview",
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      db.update(deployments)
        .set({ status: "failed", errorSummary: errText })
        .where(eq(deployments.id, newDeploymentId))
        .run();
      return NextResponse.json(
        { ok: false, error: `Runner rollback failed: ${errText}` },
        { status: 502 }
      );
    }

    return NextResponse.json(
      { ok: true, deploymentId: newDeploymentId, deployment: record },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
