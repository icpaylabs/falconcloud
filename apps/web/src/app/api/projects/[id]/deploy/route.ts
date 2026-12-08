import { NextResponse } from "next/server";
import {
  decryptSecret,
  deployments,
  envVars,
  eq,
  getDb,
  projects,
} from "@falconcloud/db";
import {
  appendDeploymentLog,
  generateId,
  getCallbackBaseUrl,
  getOperatorSettings,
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

    // Decrypt project env vars only for runner injection
    const envRows = db
      .select()
      .from(envVars)
      .where(eq(envVars.projectId, project.id))
      .all();

    const decryptedEnv = envRows.map((row) => ({
      key: row.key,
      value: decryptSecret(row.valueEncrypted),
    }));

    const op = getOperatorSettings();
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
        installCmd: project.installCmd,
        buildCmd: project.buildCmd,
        outputDir: project.outputDir,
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
