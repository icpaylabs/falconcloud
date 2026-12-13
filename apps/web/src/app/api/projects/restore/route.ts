import { NextResponse } from "next/server";
import {
  domains,
  encryptSecret,
  envVars,
  getDb,
  projectCanisters,
  projects,
} from "@falconcloud/db";
import { isPublicEnvKey } from "@falconcloud/stack-detector/env";
import { generateId } from "@/lib/server";
import { slugify } from "@/lib/utils";

interface BackupBundle {
  project?: {
    name?: string;
    slug?: string;
    repoUrl?: string;
    branch?: string;
    rootDir?: string;
    framework?: string;
    packageManager?: string;
    installCmd?: string;
    buildCmd?: string;
    outputDir?: string;
  };
  canisters?: Array<{
    canisterId: string;
    canisterType?: string;
    network?: string;
    cyclesBalance?: string;
  }>;
  domains?: Array<{
    hostname: string;
    sslStatus?: string;
  }>;
  envVars?: Array<{
    key: string;
    value: string;
  }>;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as BackupBundle;
    if (!body.project?.name || !body.project?.repoUrl) {
      return NextResponse.json(
        { ok: false, error: "Invalid backup JSON: missing project.name or project.repoUrl" },
        { status: 400 }
      );
    }

    const { db } = getDb();
    const now = new Date();
    const projectId = generateId("prj");
    const baseSlug = slugify(body.project.slug || body.project.name) || "restored-project";
    const slug = `${baseSlug}-${projectId.slice(-4)}`;

    db.insert(projects)
      .values({
        id: projectId,
        name: body.project.name,
        slug,
        repoUrl: body.project.repoUrl,
        branch: body.project.branch || "main",
        rootDir: body.project.rootDir || ".",
        framework: body.project.framework || "unknown",
        packageManager: body.project.packageManager || "npm",
        installCmd: body.project.installCmd || "npm install",
        buildCmd: body.project.buildCmd || "npm run build",
        outputDir: body.project.outputDir || "dist",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    for (const env of body.envVars ?? []) {
      if (!env.key?.trim()) continue;
      db.insert(envVars)
        .values({
          id: generateId("env"),
          projectId,
          key: env.key.trim(),
          valueEncrypted: encryptSecret(env.value ?? ""),
          isPublicPrefix: isPublicEnvKey(env.key.trim()),
          updatedAt: now,
        })
        .onConflictDoNothing()
        .run();
    }

    for (const c of body.canisters ?? []) {
      if (!c.canisterId?.trim()) continue;
      db.insert(projectCanisters)
        .values({
          id: generateId("can"),
          projectId,
          canisterId: c.canisterId.trim(),
          canisterType: c.canisterType || "asset",
          network: c.network || "ic",
          cyclesBalance: c.cyclesBalance || "0",
          lastCheckedAt: now,
        })
        .onConflictDoNothing()
        .run();
    }

    for (const d of body.domains ?? []) {
      if (!d.hostname?.trim()) continue;
      db.insert(domains)
        .values({
          id: generateId("dom"),
          projectId,
          hostname: d.hostname.trim().toLowerCase(),
          verificationToken: generateId("verify"),
          sslStatus: d.sslStatus || "pending",
          createdAt: now,
        })
        .onConflictDoNothing()
        .run();
    }

    return NextResponse.json({ ok: true, projectId, slug }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
