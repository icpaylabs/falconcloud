import { NextResponse } from "next/server";
import {
  deployments,
  desc,
  domains,
  envVars,
  eq,
  getDb,
  projectCanisters,
  projects,
  settings,
} from "@falconcloud/db";

export async function GET(
  _req: Request,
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

    const projectDeployments = db
      .select()
      .from(deployments)
      .where(eq(deployments.projectId, id))
      .orderBy(desc(deployments.createdAt))
      .all();

    const canisters = db
      .select()
      .from(projectCanisters)
      .where(eq(projectCanisters.projectId, id))
      .all();

    const projectDomains = db
      .select()
      .from(domains)
      .where(eq(domains.projectId, id))
      .orderBy(desc(domains.createdAt))
      .all();

    const envCount = db
      .select({ id: envVars.id })
      .from(envVars)
      .where(eq(envVars.projectId, id))
      .all().length;

    return NextResponse.json({
      ok: true,
      project,
      deployments: projectDeployments,
      canisters,
      domains: projectDomains,
      envCount,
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
    const body = (await req.json()) as Partial<{
      name: string;
      repoUrl: string;
      branch: string;
      rootDir: string;
      deployTarget: "fullstack" | "frontend" | "backend";
      framework: string;
      packageManager: string;
      installCmd: string;
      buildCmd: string;
      outputDir: string;
      backendDir: string;
      backendCanisterName: string;
      backendEntryFile: string | null;
    }>;

    const { db } = getDb();
    const existing = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Project not found" },
        { status: 404 }
      );
    }

    const validTarget =
      body.deployTarget === "fullstack" ||
      body.deployTarget === "frontend" ||
      body.deployTarget === "backend"
        ? body.deployTarget
        : existing.deployTarget;

    const updated = {
      name: body.name?.trim() || existing.name,
      repoUrl: body.repoUrl?.trim() || existing.repoUrl,
      branch: body.branch?.trim() || existing.branch,
      rootDir: body.rootDir?.trim() || existing.rootDir,
      deployTarget: validTarget,
      framework: body.framework?.trim() || existing.framework,
      packageManager: body.packageManager?.trim() || existing.packageManager,
      installCmd: body.installCmd ?? existing.installCmd,
      buildCmd: body.buildCmd ?? existing.buildCmd,
      outputDir: body.outputDir?.trim() || existing.outputDir,
      backendDir: body.backendDir?.trim() || existing.backendDir,
      backendCanisterName:
        body.backendCanisterName?.trim() || existing.backendCanisterName,
      backendEntryFile:
        body.backendEntryFile !== undefined
          ? body.backendEntryFile?.trim() || null
          : existing.backendEntryFile,
      updatedAt: new Date(),
    };

    db.update(projects).set(updated).where(eq(projects.id, id)).run();
    return NextResponse.json({ ok: true, project: { ...existing, ...updated } });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const deleteCanister = url.searchParams.get("deleteCanister") === "true";

    const { db } = getDb();
    const existing = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Project not found" },
        { status: 404 }
      );
    }

    if (deleteCanister) {
      const canisters = db
        .select()
        .from(projectCanisters)
        .where(eq(projectCanisters.projectId, id))
        .all();
      const runnerSetting = db
        .select()
        .from(settings)
        .where(eq(settings.key, "runner_url"))
        .get();
      const runnerUrl =
        runnerSetting?.value ||
        process.env.RUNNER_URL ||
        "http://127.0.0.1:4001";

      for (const c of canisters) {
        if (c.network === "local-preview" || c.canisterId.endsWith("-aaaab-cai")) {
          continue;
        }
        const res = await fetch(`${runnerUrl}/canister/manage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "delete",
            canisterId: c.canisterId,
            network: c.network,
          }),
        });
        const data = (await res.json()) as { ok: boolean; error?: string };
        if (!res.ok || !data.ok) {
          return NextResponse.json(
            {
              ok: false,
              error: `Failed to delete canister ${c.canisterId}: ${data.error || "unknown error"}`,
            },
            { status: 400 }
          );
        }
      }
    }

    db.delete(projects).where(eq(projects.id, id)).run();
    return NextResponse.json({ ok: true, deletedId: id, deleteCanister });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
