import { NextRequest, NextResponse } from "next/server";
import { Octokit } from "@octokit/rest";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { getGitHubOrgName } from "@/lib/github/client";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || req.nextUrl.origin;

  if (!code) {
    return NextResponse.redirect(`${appUrl}?auth_error=missing_code`);
  }

  const clientId = process.env.GITHUB_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_OAUTH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(`${appUrl}?auth_error=oauth_not_configured`);
  }

  try {
    const tokenRes = await fetch(
      "https://github.com/login/oauth/access_token",
      {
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
      }
    );

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
    };

    if (!tokenData.access_token) {
      return NextResponse.redirect(`${appUrl}?auth_error=token_exchange_failed`);
    }

    const octokit = new Octokit({ auth: tokenData.access_token });
    const { data: user } = await octokit.rest.users.getAuthenticated();

    const org = getGitHubOrgName();
    let isOrgMember = false;
    let isOrgOwner = false;

    try {
      const { data: membership } =
        await octokit.rest.orgs.getMembershipForAuthenticatedUser({ org });
      if (membership.state === "active") {
        isOrgMember = true;
        isOrgOwner = membership.role === "admin";
      }
    } catch {
      isOrgMember = false;
      isOrgOwner = false;
    }

    const sessionToken = await createSessionToken({
      login: user.login,
      name: user.name ?? null,
      avatarUrl: user.avatar_url ?? null,
      isOrgMember,
      isOrgOwner,
    });

    const response = NextResponse.redirect(appUrl);
    response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch {
    return NextResponse.redirect(`${appUrl}?auth_error=callback_failed`);
  }
}
