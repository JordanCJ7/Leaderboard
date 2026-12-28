import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { getLeaderboardData, type TimeRange } from "@/lib/queries/analytics";

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session?.isOrgOwner) {
    return NextResponse.json({ error: "Owner access required" }, { status: 403 });
  }

  const rangeParam = req.nextUrl.searchParams.get("range") ?? "90d";
  const range: TimeRange = ["7d", "30d", "90d", "all"].includes(rangeParam)
    ? (rangeParam as TimeRange)
    : "90d";

  const data = await getLeaderboardData({
    range,
    track: "overall",
    canViewPrivate: true,
  });

  const headers = [
    "Rank",
    "GitHub Login",
    "Name",
    "Raw Score",
    "Multi-Repo Multiplier",
    "Multi-Repo Bonus Points",
    "Final Total Score",
    "Qualified Repos",
    "Effective Repo Credits",
    "Top Repo Share (%)",
    "Avg Quality Multiplier",
    "PR Quality",
    "Review Quality",
    "Commit Quality",
    "Issue Quality",
    "PRs Merged",
    "PRs Opened",
    "Code Reviews",
    "Commits",
    "Issues",
    "Private Contributions",
    "Top Repository",
  ];

  const rows = data.entries.map((e) => [
    e.rank,
    e.login,
    `"${(e.name ?? "").replace(/"/g, '""')}"`,
    e.rawScore,
    e.multiRepoMultiplier,
    e.multiRepoBonusPoints,
    e.totalScore,
    e.qualifiedReposCount,
    e.effectiveRepoCredits,
    Math.round(e.topRepoShare * 100),
    e.avgQualityMultiplier,
    e.qualityByFactor.pr ?? "",
    e.qualityByFactor.review ?? "",
    e.qualityByFactor.commit ?? "",
    e.qualityByFactor.issue ?? "",
    e.prsMerged,
    e.prsOpened,
    e.reviewsCount,
    e.commitsCount,
    e.issuesCount,
    e.privateContributionsCount,
    `"${(e.topRepo ?? "").replace(/"/g, '""')}"`,
  ]);

  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sliitsesc-leaderboard-${range}.csv"`,
    },
  });
}
