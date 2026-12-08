import { NextResponse } from "next/server";
import { getCallbackBaseUrl, saveStoredGithubToken } from "@/lib/server";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const stateRaw = url.searchParams.get("state");
  const baseUrl = getCallbackBaseUrl(req.url);

  let returnTo = "/deploy/new";
  if (stateRaw) {
    try {
      const parsed = JSON.parse(
        Buffer.from(stateRaw, "base64url").toString("utf8")
      ) as { returnTo?: string };
      if (parsed.returnTo && parsed.returnTo.startsWith("/")) {
        returnTo = parsed.returnTo;
      }
    } catch {
      // ignore invalid state
    }
  }

  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;

  if (!code || !clientId || !clientSecret) {
    return NextResponse.redirect(`${baseUrl}${returnTo}?github_error=oauth_failed`);
  }

  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
      }),
    });
    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
    };
    if (!tokenData.access_token) {
      return NextResponse.redirect(`${baseUrl}${returnTo}?github_error=no_token`);
    }

    saveStoredGithubToken(tokenData.access_token);
    return NextResponse.redirect(`${baseUrl}${returnTo}?github=connected`);
  } catch {
    return NextResponse.redirect(`${baseUrl}${returnTo}?github_error=exchange_failed`);
  }
}
