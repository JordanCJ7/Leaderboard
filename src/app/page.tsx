import { getSession } from "@/lib/auth/session";
import { getLeaderboardData } from "@/lib/queries/analytics";
import { formatRelativeTime } from "@/lib/utils";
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
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          Leaderboard
        </h1>
        {data.summary.lastSyncedAt && (
          <p className="text-xs text-[var(--text-secondary)]">
            Updated {formatRelativeTime(data.summary.lastSyncedAt)}
          </p>
        )}
      </div>

      {!data.dbReady ? (
        <DatabaseSetupNotice />
      ) : (
        <LeaderboardClient initialData={data} />
      )}
    </div>
  );
}
