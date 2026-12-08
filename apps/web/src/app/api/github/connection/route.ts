import { NextResponse } from "next/server";
import {
  clearStoredGithubToken,
  getOperatorSettings,
  getStoredGithubToken,
  saveStoredGithubToken,
} from "@/lib/server";

async function fetchRunnerRepos(githubToken?: string) {
  const op = getOperatorSettings();
  const runnerUrl = op.runner_url.replace(/\/$/, "");
  const res = await fetch(`${runnerUrl}/github/repos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ githubToken }),
    signal: AbortSignal.timeout(10000),
  });
  return (await res.json()) as {
    ok: boolean;
    connected?: boolean;
    source?: string;
    user?: {
      login: string;
      name: string | null;
      avatarUrl: string;
      htmlUrl: string;
    } | null;
    repos?: Array<{
      id: number;
      name: string;
      fullName: string;
      htmlUrl: string;
      isPrivate: boolean;
      defaultBranch: string;
      language: string | null;
      updatedAt: string;
      description: string | null;
    }>;
    error?: string;
  };
}

let cachedConn: {
  payload: Record<string, unknown>;
  expiresAt: number;
} | null = null;
const CACHE_TTL_MS = 5 * 60 * 1000;

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const forceRefresh = url.searchParams.get("refresh") === "1";

    if (!forceRefresh && cachedConn && Date.now() < cachedConn.expiresAt) {
      return NextResponse.json(cachedConn.payload);
    }

    const stored = getStoredGithubToken();
    const oauthConfigured = Boolean(
      process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
    );
    const data = await fetchRunnerRepos(stored);
    const payload = {
      ok: true,
      connected: Boolean(data.connected),
      source: stored ? "saved_token" : (data.source ?? "none"),
      oauthConfigured,
      user: data.user ?? null,
      repos: data.repos ?? [],
    };
    cachedConn = { payload, expiresAt: Date.now() + CACHE_TTL_MS };
    return NextResponse.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      {
        ok: false,
        connected: false,
        oauthConfigured: Boolean(
          process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
        ),
        repos: [],
        error: message,
      },
      { status: 200 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: "save_token" | "use_gh_cli";
      token?: string;
    };

    if (body.action === "save_token") {
      const token = body.token?.trim();
      if (!token) {
        return NextResponse.json(
          { ok: false, error: "GitHub token is required" },
          { status: 400 }
        );
      }
      const data = await fetchRunnerRepos(token);
      if (!data.ok || !data.connected || !data.user) {
        return NextResponse.json(
          { ok: false, error: data.error ?? "Invalid GitHub token" },
          { status: 401 }
        );
      }
      saveStoredGithubToken(token);
      cachedConn = null;
      return NextResponse.json({
        ok: true,
        connected: true,
        source: "saved_token",
        user: data.user,
        repos: data.repos ?? [],
      });
    }

    // Default / use_gh_cli: verify local gh CLI or env token
    const data = await fetchRunnerRepos(undefined);
    if (!data.ok || !data.connected) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Local gh CLI is not signed in. Run `gh auth login` in terminal or paste a GitHub Personal Access Token.",
        },
        { status: 400 }
      );
    }
    return NextResponse.json({
      ok: true,
      connected: true,
      source: data.source ?? "gh_cli",
      user: data.user ?? null,
      repos: data.repos ?? [],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    clearStoredGithubToken();
    cachedConn = null;
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
