import { NextResponse } from "next/server";
import {
  deployments,
  desc,
  encryptSecret,
  envVars,
  eq,
  getDb,
  projects,
  type DeployTarget,
} from "@falconcloud/db";
import {
  appendDeploymentLog,
  generateId,
  getCallbackBaseUrl,
  getOperatorSettings,
  getStoredGithubToken,
} from "@/lib/server";
import { extractRepoName, slugify } from "@/lib/utils";

const ACTIVE_BUILD_STATUSES = new Set([
  "queued",
  "cloning",
  "installing",
  "building",
]);

function normalizeRepoKey(url: string): string {
  return url.trim().replace(/\/+$/, "").replace(/\.git$/i, "").toLowerCase();
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      name?: string;
      repoUrl?: string;
      branch?: string;
      rootDir?: string;
      deployTarget?: DeployTarget;
      installCmd?: string;
      buildCmd?: string;
      outputDir?: string;
      backendDir?: string;
      backendCanisterName?: string;
      backendEntryFile?: string;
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

    const { db } = getDb();
    const now = new Date();
    const branch = body.branch?.trim() || "main";
    const rootDir = body.rootDir?.trim() || ".";
    const deployTarget: DeployTarget =
      body.deployTarget === "fullstack" ||
      body.deployTarget === "backend" ||
      body.deployTarget === "frontend"
        ? body.deployTarget
        : "frontend";
    const installCmd = body.installCmd?.trim() || "npm install";
    const buildCmd = body.buildCmd?.trim() || "npm run build";
    const outputDir = body.outputDir?.trim() || "dist";
    const backendDir = body.backendDir?.trim() || "backend";
    const backendCanisterName = body.backendCanisterName?.trim() || "app";
    const backendEntryFile = body.backendEntryFile?.trim() || null;

    // Prevent duplicate projects for the same repository URL
    const targetKey = normalizeRepoKey(repoUrl);
    const existingProject = db
      .select()
      .from(projects)
      .all()
      .find((p) => normalizeRepoKey(p.repoUrl) === targetKey);

    let projectId: string;
    let projectName: string;

    if (existingProject) {
      projectId = existingProject.id;
      projectName = body.name?.trim() || existingProject.name;

      // Return active build deployment if one is already running (idempotent double-click guard)
      const latestDep = db
        .select()
        .from(deployments)
        .where(eq(deployments.projectId, projectId))
        .orderBy(desc(deployments.createdAt))
        .limit(1)
        .get();
      if (latestDep && ACTIVE_BUILD_STATUSES.has(latestDep.status)) {
        return NextResponse.json(
          { ok: true, projectId, deploymentId: latestDep.id, reused: true },
          { status: 200 }
        );
      }

      db.update(projects)
        .set({
          name: projectName,
          branch,
          rootDir,
          deployTarget,
          installCmd,
          buildCmd,
          outputDir,
          backendDir,
          backendCanisterName,
          backendEntryFile,
          updatedAt: now,
        })
        .where(eq(projects.id, projectId))
        .run();
    } else {
      projectName = body.name?.trim() || extractRepoName(repoUrl);
      const baseSlug = slugify(projectName) || "project";
      const existingSlug = db
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.slug, baseSlug))
        .get();

      projectId = generateId("prj");
      const slug = existingSlug ? `${baseSlug}-${projectId.slice(-4)}` : baseSlug;

      db.insert(projects)
        .values({
          id: projectId,
          name: projectName,
          slug,
          repoUrl,
          branch,
          rootDir,
          deployTarget,
          framework: "unknown",
          packageManager: "npm",
          installCmd,
          buildCmd,
          outputDir,
          backendDir,
          backendCanisterName,
          backendEntryFile,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }

    const cleanEnvEntries = (body.envEntries ?? []).filter(
      (e) => e.key.trim().length > 0
    );
    if (cleanEnvEntries.length > 0) {
      db.delete(envVars).where(eq(envVars.projectId, projectId)).run();
      for (const entry of cleanEnvEntries) {
        const key = entry.key.trim();
        db.insert(envVars)
          .values({
            id: generateId("env"),
            projectId,
            key,
            valueEncrypted: encryptSecret(entry.value),
            isPublicPrefix:
              key.startsWith("NEXT_PUBLIC_") ||
              key.startsWith("VITE_") ||
              key.startsWith("PUBLIC_"),
            updatedAt: now,
          })
          .run();
      }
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
      message: `Deployment ${deploymentId} queued for ${projectName} (${repoUrl}@${branch}).`,
    });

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
        deployTarget,
        installCmd,
        buildCmd,
        outputDir,
        backendDir,
        backendCanisterName,
        backendEntryFile,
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
