import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { isGitHubIngestionConfigured } from "@/lib/github/client";
import { syncOrganization } from "@/lib/github/sync";

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session?.isOrgOwner) {
    return NextResponse.json({ error: "Owner access required" }, { status: 403 });
  }

  if (!isGitHubIngestionConfigured()) {
    return NextResponse.json(
      {
        error:
          "GitHub App or GITHUB_TOKEN is not configured in environment variables.",
      },
      { status: 400 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    lookbackDays?: number | "all" | null;
  };
  const lookbackDays: number | null =
    body.lookbackDays === "all" || body.lookbackDays === null
      ? null
      : typeof body.lookbackDays === "number" &&
          body.lookbackDays >= 1 &&
          body.lookbackDays <= 3650
        ? body.lookbackDays
        : 90;

  const result = await syncOrganization({
    lookbackDays,
    source: `admin:${session.login}`,
  });

  return NextResponse.json({ ok: true, ...result });
}
