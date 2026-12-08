import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCallbackBaseUrl } from "@/lib/server";

export async function GET(req: Request) {
  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId) {
    return NextResponse.json(
      { ok: false, error: "GITHUB_CLIENT_ID is not configured" },
      { status: 400 }
    );
  }

  const url = new URL(req.url);
  const returnTo = url.searchParams.get("returnTo") || "/deploy/new";
  const baseUrl = getCallbackBaseUrl(req.url);
  const redirectUri = `${baseUrl}/api/github/oauth/callback`;
  const state = Buffer.from(
    JSON.stringify({
      nonce: crypto.randomBytes(8).toString("hex"),
      returnTo,
    })
  ).toString("base64url");

  const ghUrl = new URL("https://github.com/login/oauth/authorize");
  ghUrl.searchParams.set("client_id", clientId);
  ghUrl.searchParams.set("redirect_uri", redirectUri);
  ghUrl.searchParams.set("scope", "repo read:user");
  ghUrl.searchParams.set("state", state);

  return NextResponse.redirect(ghUrl.toString());
}
