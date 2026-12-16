import { NextRequest, NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db";
import { isGitHubIngestionConfigured } from "@/lib/github/client";
import { syncOrganization } from "@/lib/github/sync";

async function handleCron(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get("authorization");

  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured() || !isGitHubIngestionConfigured()) {
    return NextResponse.json(
      { error: "Database or GitHub credentials are not configured." },
      { status: 503 }
    );
  }

  const lookbackDaysParam = Number(
    req.nextUrl.searchParams.get("lookbackDays") ?? "14"
  );
  const lookbackDays = Number.isFinite(lookbackDaysParam)
    ? Math.min(365, Math.max(1, lookbackDaysParam))
    : 14;

  const result = await syncOrganization({
    lookbackDays,
    source: "cron",
  });

  return NextResponse.json({ ok: true, ...result });
}

export async function GET(req: NextRequest) {
  return handleCron(req);
}

export async function POST(req: NextRequest) {
  return handleCron(req);
}
