import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import {
  getLeaderboardData,
  type LeaderboardTrack,
  type TimeRange,
} from "@/lib/queries/analytics";

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  const canViewPrivate = Boolean(session?.isOrgMember);

  const rangeParam = req.nextUrl.searchParams.get("range") ?? "30d";
  const trackParam = req.nextUrl.searchParams.get("track") ?? "overall";
  const search = req.nextUrl.searchParams.get("search") ?? "";

  const range: TimeRange = ["7d", "30d", "90d", "all"].includes(rangeParam)
    ? (rangeParam as TimeRange)
    : "30d";

  const track: LeaderboardTrack = [
    "overall",
    "builders",
    "reviewers",
    "maintainers",
    "quality",
  ].includes(trackParam)
    ? (trackParam as LeaderboardTrack)
    : "overall";

  const data = await getLeaderboardData({
    range,
    track,
    search,
    canViewPrivate,
  });

  return NextResponse.json(data);
}
