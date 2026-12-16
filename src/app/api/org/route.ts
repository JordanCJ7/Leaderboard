import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { getOrgPulseData, type TimeRange } from "@/lib/queries/analytics";

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  const canViewPrivate = Boolean(session?.isOrgMember);

  const rangeParam = req.nextUrl.searchParams.get("range") ?? "30d";
  const range: TimeRange = ["7d", "30d", "90d", "all"].includes(rangeParam)
    ? (rangeParam as TimeRange)
    : "30d";

  const data = await getOrgPulseData(range, canViewPrivate);
  return NextResponse.json(data);
}
