import Link from "next/link";
import { Scale } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { getLeaderboardData } from "@/lib/queries/analytics";
import { DatabaseSetupNotice } from "@/components/DatabaseSetupNotice";
import { LeaderboardClient } from "@/components/LeaderboardClient";

export const dynamic = "force-dynamic";

export default async function LeaderboardPage() {
  const session = await getSession();
  const canViewPrivate = Boolean(session?.isOrgMember);
  const data = await getLeaderboardData({
    range: "30d",
    track: "overall",
    canViewPrivate,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 px-3 py-1 text-xs font-semibold text-[var(--accent-primary)] ring-1 ring-sky-500/30">
            github.com/sliitsesc
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            SLIIT SESC Engineering Leaderboard
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
            Transparent contribution scoring across PRs, code reviews, commits,
            and issue management—weighted by repository tier and deterministic
            work-quality heuristics.
          </p>
        </div>

        <Link
          href="/scoring"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
        >
          <Scale className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
          View Scoring Formula
        </Link>
      </div>

      {!data.dbReady ? (
        <DatabaseSetupNotice />
      ) : (
        <LeaderboardClient initialData={data} canViewPrivate={canViewPrivate} />
      )}
    </div>
  );
}
