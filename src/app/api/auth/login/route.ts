import { NextResponse } from "next/server";

export async function GET() {
  const clientId = process.env.GITHUB_OAUTH_CLIENT_ID?.trim();
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";

  if (!clientId) {
    return NextResponse.json(
      { error: "GITHUB_OAUTH_CLIENT_ID is not configured." },
      { status: 500 }
    );
  }

  const redirectUri = `${appUrl.replace(/\/$/, "")}/api/auth/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: "read:user read:org",
  });

  return NextResponse.redirect(
    `https://github.com/login/oauth/authorize?${params.toString()}`
  );
}
