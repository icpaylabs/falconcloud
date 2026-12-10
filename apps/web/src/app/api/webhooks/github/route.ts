import crypto from "node:crypto";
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
  generateId,
  getOperatorSettings,
  getStoredGithubToken,
} from "@/lib/server";

function verifyGithubSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader?.startsWith("sha256=")) return false;
  const expected = `sha256=${crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex")}`;
  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function normalizeGithubUrl(url: string): string {
  return url
    .trim()
    .toLowerCase()
    .replace(/\.git$/, "")
    .replace(/\/+$/, "");
}

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const webhookSecret = process.env.GITHUB_WEBHOOK_SECRET?.trim();
    if (webhookSecret) {
      const sig = req.headers.get("x-hub-signature-256");
      if (!verifyGithubSignature(rawBody, sig, webhookSecret)) {
        return NextResponse.json(
          { ok: false, error: "Invalid GitHub webhook signature" },
          { status: 401 }
        );
      }
    }

    const event = req.headers.get("x-github-event");
    if (event === "ping") {
      return NextResponse.json({ ok: true, pong: true });
    }
    if (event !== "push") {
      return NextResponse.json({ ok: true, ignored: event ?? "unknown" });
    }

    const payload = JSON.parse(rawBody) as {
      ref?: string;
      repository?: { html_url?: string; clone_url?: string };
    };
    const branch = payload.ref?.replace(/^refs\/heads\//, "") ?? "";
    const repoUrl = payload.repository?.html_url ?? payload.repository?.clone_url ?? "";
    if (!branch || !repoUrl) {
      return NextResponse.json(
        { ok: false, error: "Missing ref or repository URL" },
        { status: 400 }
      );
    }

    const normalizedTarget = normalizeGithubUrl(repoUrl);
    const { db } = getDb();
    const allProjects = db.select().from(projects).all();
    const matching = allProjects.filter(
      (p) => normalizeGithubUrl(p.repoUrl) === normalizedTarget && p.branch === branch
    );

    if (matching.length === 0) {
      return NextResponse.json({ ok: true, triggered: 0 });
    }

    const op = getOperatorSettings();
    const runnerUrl = op.runner_url.replace(/\/$/, "");
    const callbackBaseUrl = process.env.FALCONCLOUD_WEB_URL ?? "http://127.0.0.1:3000";
    const storedToken = getStoredGithubToken();
    const triggeredIds: string[] = [];

    for (const project of matching) {
      const deploymentId = generateId("dep");
      db.insert(deployments)
        .values({
          id: deploymentId,
          projectId: project.id,
          branch: project.branch,
          status: "queued",
          createdAt: new Date(),
        })
        .run();

      const storedEnv = db
        .select()
        .from(envVars)
        .where(eq(envVars.projectId, project.id))
        .all()
        .map((row) => ({ key: row.key, value: decryptSecret(row.valueEncrypted) }));

      void fetch(`${runnerUrl}/build`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deploymentId,
          repoUrl: project.repoUrl,
          branch: project.branch,
          rootDir: project.rootDir,
          installCmd: project.installCmd,
          buildCmd: project.buildCmd,
          outputDir: project.outputDir,
          envVars: storedEnv,
          callbackBaseUrl,
          githubToken: storedToken,
        }),
      }).catch(() => undefined);

      triggeredIds.push(deploymentId);
    }

    return NextResponse.json({
      ok: true,
      triggered: triggeredIds.length,
      deploymentIds: triggeredIds,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
