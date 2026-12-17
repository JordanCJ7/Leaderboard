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
    fromDate?: string | null;
    toDate?: string | null;
    repoName?: string | null;
    repoNames?: string[] | null;
  };

  let sinceDate: Date | null = null;
  let untilDate: Date | null = null;

  if (typeof body.fromDate === "string" && body.fromDate.trim()) {
    const parsedFrom = new Date(`${body.fromDate.trim()}T00:00:00.000Z`);
    if (Number.isNaN(parsedFrom.getTime())) {
      return NextResponse.json(
        { error: "Invalid fromDate format. Expected YYYY-MM-DD." },
        { status: 400 }
      );
    }
    sinceDate = parsedFrom;
  }

  if (typeof body.toDate === "string" && body.toDate.trim()) {
    const parsedTo = new Date(`${body.toDate.trim()}T23:59:59.999Z`);
    if (Number.isNaN(parsedTo.getTime())) {
      return NextResponse.json(
        { error: "Invalid toDate format. Expected YYYY-MM-DD." },
        { status: 400 }
      );
    }
    untilDate = parsedTo;
  }

  if (sinceDate && untilDate && sinceDate > untilDate) {
    return NextResponse.json(
      { error: "fromDate cannot be later than toDate." },
      { status: 400 }
    );
  }

  const lookbackDays: number | null =
    body.lookbackDays === "all" || body.lookbackDays === null
      ? null
      : typeof body.lookbackDays === "number" &&
          body.lookbackDays >= 1 &&
          body.lookbackDays <= 3650
        ? body.lookbackDays
        : 90;

  const repoNames: string[] = [];
  if (typeof body.repoName === "string" && body.repoName.trim()) {
    repoNames.push(body.repoName.trim());
  }
  if (Array.isArray(body.repoNames)) {
    for (const r of body.repoNames) {
      if (typeof r === "string" && r.trim()) {
        repoNames.push(r.trim());
      }
    }
  }

  const result = await syncOrganization({
    lookbackDays,
    sinceDate,
    untilDate,
    repoNames: repoNames.length > 0 ? repoNames : undefined,
    source:
      repoNames.length > 0
        ? `admin-repo:${session.login}`
        : `admin:${session.login}`,
  });

  return NextResponse.json({
    ok: true,
    ...result,
    syncedAt: new Date().toISOString(),
  });
}
