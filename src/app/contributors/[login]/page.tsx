import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, ShieldCheck } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { getContributorProfile } from "@/lib/queries/analytics";
import { formatScore } from "@/lib/utils";
import { QualityBadge } from "@/components/Badges";
import { ContributorCharts } from "@/components/ContributorCharts";
import { ScoreReceiptTable } from "@/components/ScoreReceiptTable";

export const dynamic = "force-dynamic";

export default async function ContributorDetailPage({
  params,
}: {
  params: Promise<{ login: string }>;
}) {
  const { login } = await params;
  const session = await getSession();
  const canViewPrivate = Boolean(session?.isOrgMember);
  const profile = await getContributorProfile(login, canViewPrivate);

  if (!profile) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to Leaderboard
      </Link>

      {/* Profile Header */}
      <div className="surface-card flex flex-col justify-between gap-5 p-6 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          {profile.contributor.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.contributor.avatarUrl}
              alt={profile.contributor.login}
              className="h-16 w-16 rounded-full ring-2 ring-[var(--border-strong)]"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-lg font-bold">
              {profile.contributor.login.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-[var(--text-primary)]">
                {profile.contributor.name || profile.contributor.login}
              </h1>
              {profile.contributor.orgRole === "owner" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-xs font-medium text-[var(--accent-secondary)] ring-1 ring-indigo-500/30">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Org Owner
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-3 text-sm text-[var(--text-secondary)]">
              <span>@{profile.contributor.login}</span>
              {profile.contributor.htmlUrl && (
                <a
                  href={profile.contributor.htmlUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-[var(--accent-primary)] hover:underline"
                >
                  GitHub Profile
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 sm:text-right">
          <div className="surface-elevated px-4 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              Total Score
            </div>
            <div className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
              {formatScore(profile.stats.totalScore)}
            </div>
          </div>
          <div className="surface-elevated px-4 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              Avg Quality
            </div>
            <div className="mt-1">
              <QualityBadge multiplier={profile.stats.avgQualityMultiplier} />
            </div>
          </div>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {[
          { label: "PRs Merged", value: profile.stats.prsMerged },
          { label: "Code Reviews", value: profile.stats.reviews },
          { label: "Commits", value: profile.stats.commits },
          { label: "Issues", value: profile.stats.issues },
          { label: "Active Days", value: profile.stats.activeDays },
        ].map((stat) => (
          <div key={stat.label} className="surface-card p-4">
            <div className="text-xs text-[var(--text-secondary)]">
              {stat.label}
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[var(--text-primary)]">
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      <ContributorCharts
        radarData={profile.radarData}
        repoDistribution={profile.repoDistribution}
      />

      <ScoreReceiptTable events={profile.receiptEvents} />
    </div>
  );
}
