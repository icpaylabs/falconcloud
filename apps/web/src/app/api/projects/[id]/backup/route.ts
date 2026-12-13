import { NextResponse } from "next/server";
import {
  decryptSecret,
  deployments,
  desc,
  domains,
  envVars,
  eq,
  getDb,
  projectCanisters,
  projects,
} from "@falconcloud/db";
import { generateProjectControllerPem } from "@falconcloud/icp-deployer";
import { getOperatorSettings } from "@/lib/server";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { db } = getDb();
    const project = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!project) {
      return NextResponse.json({ ok: false, error: "Project not found" }, { status: 404 });
    }

    const canisters = db
      .select()
      .from(projectCanisters)
      .where(eq(projectCanisters.projectId, id))
      .all();
    const domainRows = db
      .select()
      .from(domains)
      .where(eq(domains.projectId, id))
      .all();
    const envs = db
      .select()
      .from(envVars)
      .where(eq(envVars.projectId, id))
      .all()
      .map((e) => ({ key: e.key, value: decryptSecret(e.valueEncrypted) }));
    const deps = db
      .select()
      .from(deployments)
      .where(eq(deployments.projectId, id))
      .orderBy(desc(deployments.createdAt))
      .limit(20)
      .all();

    const bundle = {
      exportedAt: new Date().toISOString(),
      project: {
        id: project.id,
        name: project.name,
        slug: project.slug,
        repoUrl: project.repoUrl,
        branch: project.branch,
        rootDir: project.rootDir,
        framework: project.framework,
        packageManager: project.packageManager,
        installCmd: project.installCmd,
        buildCmd: project.buildCmd,
        outputDir: project.outputDir,
      },
      canisters: canisters.map((c) => ({
        canisterId: c.canisterId,
        canisterType: c.canisterType,
        network: c.network,
        cyclesBalance: c.cyclesBalance,
      })),
      domains: domainRows.map((d) => ({
        hostname: d.hostname,
        sslStatus: d.sslStatus,
        verifiedAt: d.verifiedAt,
      })),
      envVars: envs,
      deployments: deps.map((d) => ({
        id: d.id,
        branch: d.branch,
        commitSha: d.commitSha,
        manifestHash: d.manifestHash,
        liveUrl: d.liveUrl,
        status: d.status,
      })),
    };

    const url = new URL(req.url);
    if (url.searchParams.get("download") === "1") {
      return new NextResponse(JSON.stringify(bundle, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="${project.slug}-backup.json"`,
        },
      });
    }

    return NextResponse.json({ ok: true, bundle });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { db } = getDb();
    const project = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!project) {
      return NextResponse.json({ ok: false, error: "Project not found" }, { status: 404 });
    }

    const canisters = db
      .select()
      .from(projectCanisters)
      .where(eq(projectCanisters.projectId, id))
      .all();

    const { principal, pem } = generateProjectControllerPem();
    const op = getOperatorSettings();
    const runnerUrl = op.runner_url.replace(/\/$/, "");

    const updatedCanisters: string[] = [];
    for (const c of canisters) {
      const res = await fetch(`${runnerUrl}/canister/manage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_controller",
          canisterId: c.canisterId,
          network: c.network,
          controllerPrincipal: principal,
        }),
      });
      if (res.ok) updatedCanisters.push(c.canisterId);
    }

    return NextResponse.json({
      ok: true,
      slug: project.slug,
      principal,
      pem,
      canistersUpdated: updatedCanisters,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
