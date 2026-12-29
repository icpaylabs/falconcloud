import { NextResponse } from "next/server";
import { deployments, eq, getDb, projects } from "@falconcloud/db";
import {
  appendDeploymentLog,
  generateId,
  getCallbackBaseUrl,
  getOperatorSettings,
} from "@/lib/server";
import { slugify } from "@/lib/utils";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      name?: string;
      files?: Array<{ path: string; contentBase64: string }>;
    };

    const name = body.name?.trim() || "static-site";
    const files = Array.isArray(body.files) ? body.files : [];
    if (files.length === 0) {
      return NextResponse.json(
        { ok: false, error: "At least one static file is required" },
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
    const projectId = generateId("prj");
    const slug = `${slugify(name) || "static-site"}-${projectId.slice(-4)}`;

    db.insert(projects)
      .values({
        id: projectId,
        name,
        slug,
        repoUrl: `local://${slug}`,
        branch: "upload",
        rootDir: ".",
        framework: "static",
        packageManager: "none",
        installCmd: "",
        buildCmd: "",
        outputDir: ".",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const deploymentId = generateId("dep");
    db.insert(deployments)
      .values({
        id: deploymentId,
        projectId,
        branch: "upload",
        status: "queued",
        createdAt: now,
      })
      .run();

    appendDeploymentLog({
      deploymentId,
      phase: "queued",
      level: "info",
      message: `Packaging ${files.length} uploaded static asset(s) for ${name}...`,
    });

    const runnerUrl = op.runner_url.replace(/\/$/, "");
    const callbackBaseUrl = getCallbackBaseUrl(req.url);

    const runnerRes = await fetch(`${runnerUrl}/build-bundle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deploymentId, callbackBaseUrl, files }),
    });

    if (!runnerRes.ok) {
      const errText = await runnerRes.text();
      db.update(deployments)
        .set({ status: "failed", errorSummary: errText })
        .where(eq(deployments.id, deploymentId))
        .run();
      return NextResponse.json(
        { ok: false, error: `Runner rejected bundle: ${errText}` },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, projectId, deploymentId }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
