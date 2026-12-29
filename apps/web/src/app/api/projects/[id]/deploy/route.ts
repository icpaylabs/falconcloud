import { NextResponse } from "next/server";
import {
  deployments,
  eq,
  getDb,
  projects,
} from "@falconcloud/db";
import {
  appendDeploymentLog,
  generateId,
  getCallbackBaseUrl,
  getOperatorSettings,
  getProjectBuildEnv,
  getStoredGithubToken,
} from "@/lib/server";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { db } = getDb();
    const project = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!project) {
      return NextResponse.json(
        { ok: false, error: "Project not found" },
        { status: 404 }
      );
    }

    const op = getOperatorSettings();
    if (!op.operator_principal || op.operator_principal === "2vxsx-fae") {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Operator principal is not configured (currently anonymous 2vxsx-fae). Configure your operator principal in Settings or Wallet before deploying.",
        },
        { status: 400 }
      );
    }

    let body: { branch?: string; githubToken?: string } = {};
    try {
      body = (await req.json()) as { branch?: string; githubToken?: string };
    } catch {
      // optional body
    }

    const deploymentId = generateId("dep");
    const now = new Date();
    const branch = body.branch?.trim() || project.branch;

    const record = {
      id: deploymentId,
      projectId: project.id,
      commitSha: null,
      branch,
      status: "queued" as const,
      assetCount: 0,
      totalBytes: 0,
      manifestHash: null,
      durationMs: null,
      liveUrl: null,
      errorSummary: null,
      createdAt: now,
      completedAt: null,
    };

    db.insert(deployments).values(record).run();

    appendDeploymentLog({
      deploymentId,
      phase: "queued",
      level: "info",
      message: `Deployment ${deploymentId} queued for ${project.name} (${project.repoUrl}@${branch}).`,
    });

    const decryptedEnv = getProjectBuildEnv(project.id);

    const runnerUrl = op.runner_url.replace(/\/$/, "");
    const callbackBaseUrl = getCallbackBaseUrl(req.url);

    const runnerRes = await fetch(`${runnerUrl}/build`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        deploymentId,
        repoUrl: project.repoUrl,
        branch,
        rootDir: project.rootDir,
        deployTarget: project.deployTarget ?? "frontend",
        installCmd: project.installCmd,
        buildCmd: project.buildCmd,
        outputDir: project.outputDir,
        backendDir: project.backendDir ?? "backend",
        backendCanisterName: project.backendCanisterName ?? "app",
        backendEntryFile: project.backendEntryFile ?? undefined,
        envVars: decryptedEnv,
        callbackBaseUrl,
        githubToken: body.githubToken?.trim() || getStoredGithubToken(),
      }),
    });

    if (!runnerRes.ok) {
      const errText = await runnerRes.text();
      db.update(deployments)
        .set({ status: "failed", errorSummary: `Runner rejected build: ${errText}` })
        .where(eq(deployments.id, deploymentId))
        .run();
      return NextResponse.json(
        { ok: false, error: `Runner rejected build: ${errText}` },
        { status: 502 }
      );
    }

    return NextResponse.json(
      { ok: true, deploymentId, deployment: record },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
