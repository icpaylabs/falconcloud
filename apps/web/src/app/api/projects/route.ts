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
} from "@falconcloud/db";
import { generateId } from "@/lib/server";
import { extractRepoName, slugify } from "@/lib/utils";

export async function GET() {
  try {
    const { db } = getDb();
    const allProjects = db
      .select()
      .from(projects)
      .orderBy(desc(projects.updatedAt))
      .all();

    const enriched = allProjects.map((project) => {
      const latestDeployment =
        db
          .select()
          .from(deployments)
          .where(eq(deployments.projectId, project.id))
          .orderBy(desc(deployments.createdAt))
          .limit(1)
          .get() ?? null;

      const canisters = db
        .select()
        .from(projectCanisters)
        .where(eq(projectCanisters.projectId, project.id))
        .all();

      const envCount = db
        .select({ id: envVars.id })
        .from(envVars)
        .where(eq(envVars.projectId, project.id))
        .all().length;

      const domainCount = db
        .select({ id: domains.id })
        .from(domains)
        .where(eq(domains.projectId, project.id))
        .all().length;

      return {
        ...project,
        latestDeployment,
        canisters,
        envCount,
        domainCount,
      };
    });

    return NextResponse.json({ ok: true, projects: enriched });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      name?: string;
      repoUrl?: string;
      branch?: string;
      rootDir?: string;
      framework?: string;
      packageManager?: string;
      installCmd?: string;
      buildCmd?: string;
      outputDir?: string;
    };

    if (!body.repoUrl || body.repoUrl.trim().length === 0) {
      return NextResponse.json(
        { ok: false, error: "repoUrl is required" },
        { status: 400 }
      );
    }

    const { db } = getDb();
    const now = new Date();
    const derivedName = body.name?.trim() || extractRepoName(body.repoUrl);
    const baseSlug = slugify(derivedName) || "project";
    const existingSlug = db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.slug, baseSlug))
      .get();

    const id = generateId("prj");
    const slug = existingSlug ? `${baseSlug}-${id.slice(-4)}` : baseSlug;

    const record = {
      id,
      name: derivedName,
      slug,
      repoUrl: body.repoUrl.trim(),
      branch: body.branch?.trim() || "main",
      rootDir: body.rootDir?.trim() || ".",
      framework: body.framework?.trim() || "unknown",
      packageManager: body.packageManager?.trim() || "npm",
      installCmd: body.installCmd ?? "npm install",
      buildCmd: body.buildCmd ?? "npm run build",
      outputDir: body.outputDir?.trim() || "dist",
      createdAt: now,
      updatedAt: now,
    };

    db.insert(projects).values(record).run();

    return NextResponse.json({ ok: true, project: record }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
