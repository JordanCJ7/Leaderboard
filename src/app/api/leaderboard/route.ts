import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import {
  getLeaderboardData,
  type LeaderboardTrack,
  type QualityFactor,
  type TimeRange,
} from "@/lib/queries/analytics";

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  const canViewPrivate = Boolean(session?.isOrgMember);

  const rangeParam = req.nextUrl.searchParams.get("range") ?? "30d";
  const trackParam = req.nextUrl.searchParams.get("track") ?? "overall";
  const qualityFactorParam =
    req.nextUrl.searchParams.get("qualityFactor") ?? "overall";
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
    "cross_repo",
  ].includes(trackParam)
    ? (trackParam as LeaderboardTrack)
    : "overall";

  const qualityFactor: QualityFactor = [
    "overall",
    "pr",
    "review",
    "commit",
    "issue",
  ].includes(qualityFactorParam)
    ? (qualityFactorParam as QualityFactor)
    : "overall";

  const data = await getLeaderboardData({
    range,
    track,
    qualityFactor,
    search,
    canViewPrivate,
  });

  return NextResponse.json(data);
}
