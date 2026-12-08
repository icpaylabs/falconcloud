import { NextResponse } from "next/server";
import { getOperatorSettings, getStoredGithubToken } from "@/lib/server";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      repoUrl?: string;
      branch?: string;
      rootDir?: string;
      githubToken?: string;
    };

    if (!body.repoUrl || body.repoUrl.trim().length === 0) {
      return NextResponse.json(
        { ok: false, error: "repoUrl is required" },
        { status: 400 }
      );
    }

    const op = getOperatorSettings();
    const runnerUrl = op.runner_url.replace(/\/$/, "");

    const response = await fetch(`${runnerUrl}/detect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        repoUrl: body.repoUrl.trim(),
        branch: body.branch?.trim() || undefined,
        rootDir: body.rootDir?.trim() || ".",
        githubToken: body.githubToken?.trim() || getStoredGithubToken(),
      }),
    });

    const data = (await response.json()) as Record<string, unknown>;
    return NextResponse.json(data, { status: response.status });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      {
        ok: false,
        error: `Failed to reach build runner for stack detection: ${message}`,
      },
      { status: 502 }
    );
  }
}
