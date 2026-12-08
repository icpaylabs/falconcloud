import { NextResponse } from "next/server";
import {
  deployments,
  encryptSecret,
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
import { extractRepoName, slugify } from "@/lib/utils";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      name?: string;
      repoUrl?: string;
      branch?: string;
      rootDir?: string;
      installCmd?: string;
      buildCmd?: string;
      outputDir?: string;
      githubToken?: string;
      envEntries?: Array<{ key: string; value: string }>;
    };

    const repoUrl = body.repoUrl?.trim();
    if (!repoUrl) {
      return NextResponse.json(
        { ok: false, error: "repoUrl is required" },
        { status: 400 }
      );
    }

    const { db } = getDb();
    const now = new Date();
    const derivedName = body.name?.trim() || extractRepoName(repoUrl);
    const baseSlug = slugify(derivedName) || "project";
    const existingSlug = db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.slug, baseSlug))
      .get();

    const projectId = generateId("prj");
    const slug = existingSlug ? `${baseSlug}-${projectId.slice(-4)}` : baseSlug;
    const branch = body.branch?.trim() || "main";
    const rootDir = body.rootDir?.trim() || ".";
    const installCmd = body.installCmd?.trim() || "npm install";
    const buildCmd = body.buildCmd?.trim() || "npm run build";
    const outputDir = body.outputDir?.trim() || "dist";

    db.insert(projects)
      .values({
        id: projectId,
        name: derivedName,
        slug,
        repoUrl,
        branch,
        rootDir,
        framework: "unknown",
        packageManager: "npm",
        installCmd,
        buildCmd,
        outputDir,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const cleanEnvEntries = (body.envEntries ?? []).filter(
      (e) => e.key.trim().length > 0
    );
    for (const entry of cleanEnvEntries) {
      const key = entry.key.trim();
      db.insert(envVars)
        .values({
          id: generateId("env"),
          projectId,
          key,
          valueEncrypted: encryptSecret(entry.value),
          isPublicPrefix: key.startsWith("NEXT_PUBLIC_") || key.startsWith("VITE_") || key.startsWith("PUBLIC_"),
          updatedAt: now,
        })
        .run();
    }

    const deploymentId = generateId("dep");
    db.insert(deployments)
      .values({
        id: deploymentId,
        projectId,
        commitSha: null,
        branch,
        status: "queued",
        assetCount: 0,
        totalBytes: 0,
        manifestHash: null,
        durationMs: null,
        liveUrl: null,
        errorSummary: null,
        createdAt: now,
        completedAt: null,
      })
      .run();

    appendDeploymentLog({
      deploymentId,
      phase: "queued",
      level: "info",
      message: `Deployment ${deploymentId} queued for ${derivedName} (${repoUrl}@${branch}).`,
    });

    const op = getOperatorSettings();
    const runnerUrl = op.runner_url.replace(/\/$/, "");
    const callbackBaseUrl = getCallbackBaseUrl(req.url);

    const runnerRes = await fetch(`${runnerUrl}/build`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        deploymentId,
        repoUrl,
        branch,
        rootDir,
        installCmd,
        buildCmd,
        outputDir,
        envVars: cleanEnvEntries.map((e) => ({
          key: e.key.trim(),
          value: e.value,
        })),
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
      { ok: true, projectId, deploymentId },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
