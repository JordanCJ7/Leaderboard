import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { getRepositoryDetail } from "@/lib/queries/analytics";
import { cn, formatRelativeTime, formatScore } from "@/lib/utils";
import {
  EventTypeBadge,
  HealthBadge,
  QualityBadge,
  TierBadge,
} from "@/components/Badges";
import { DatabaseSetupNotice } from "@/components/DatabaseSetupNotice";
import { RepoDetailCharts } from "@/components/RepoDetailCharts";

export const dynamic = "force-dynamic";

export default async function RepositoryDetailPage({
  params,
}: {
  params: Promise<{ name: string }>;
}) {
  const { name } = await params;
  const session = await getSession();
  const canViewPrivate = Boolean(session?.isOrgMember);
  const result = await getRepositoryDetail(name, canViewPrivate);

  if (result.status === "not_configured") {
    return <DatabaseSetupNotice />;
  }
  if (result.status === "not_found") {
    notFound();
  }
  if (result.status === "forbidden") {
    return (
      <div className="surface-card mx-auto max-w-xl p-8 text-center">
        <Lock
          className="mx-auto h-10 w-10 text-[var(--accent-amber)]"
          aria-hidden="true"
        />
        <h1 className="mt-4 text-xl font-bold text-[var(--text-primary)]">
          Private Repository Access Required
        </h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          This repository is internal to the SLIIT SESC GitHub organization. Sign
          in with your GitHub account to view repository-level analytics.
        </p>
        <a
          href="/api/auth/login"
          className="mt-5 inline-flex items-center rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500"
        >
          Sign in with GitHub
        </a>
      </div>
    );
  }

  const { repository: repo, busFactor, leaderboard, timeline, recentEvents } =
    result;

  return (
    <div className="space-y-6">
      <Link
        href="/repos"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to Repositories
      </Link>

      {/* Repo Header */}
      <div className="surface-card flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {repo.isPrivate && (
              <Lock
                className="h-4 w-4 text-[var(--accent-amber)]"
                aria-label="Private repository"
              />
            )}
            <h1 className="text-2xl font-bold text-[var(--text-primary)]">
              {repo.name}
            </h1>
            <HealthBadge health={repo.health} />
            <TierBadge tier={repo.tier} />
          </div>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            {repo.description || "No repository description."}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
            {repo.language && <span>Primary: {repo.language}</span>}
            <span>Open PRs: {repo.openPrsCount}</span>
            <span>Open Issues: {repo.openIssuesCount}</span>
            <span>Last push: {formatRelativeTime(repo.lastPushedAt)}</span>
            <a
              href={repo.htmlUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline"
            >
              Open on GitHub
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="surface-elevated px-5 py-3 text-right">
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            Total Repo Impact
          </div>
          <div className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
            {formatScore(repo.totalScore)} pts
          </div>
        </div>
      </div>

      {/* Bus Factor & Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="surface-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Bus Factor &amp; Continuity Risk
              </h2>
              {busFactor.risk === "Healthy" ? (
                <ShieldCheck
                  className="h-5 w-5 text-[var(--accent-emerald)]"
                  aria-hidden="true"
                />
              ) : (
                <AlertTriangle
                  className={cn(
                    "h-5 w-5",
                    busFactor.risk === "High"
                      ? "text-[var(--accent-rose)]"
                      : "text-[var(--accent-amber)]"
                  )}
                  aria-hidden="true"
                />
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Measures whether knowledge is distributed across multiple SESC
              maintainers or concentrated in a single contributor.
            </p>
          </div>

          <div className="mt-5 space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-[var(--text-secondary)]">
                Risk Status
              </span>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                  busFactor.risk === "Healthy"
                    ? "bg-emerald-500/15 text-[var(--accent-emerald)]"
                    : busFactor.risk === "Moderate"
                      ? "bg-amber-500/15 text-[var(--accent-amber)]"
                      : "bg-rose-500/15 text-[var(--accent-rose)]"
                )}
              >
                {busFactor.risk}
              </span>
            </div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-[var(--text-secondary)]">
                Top Contributor Share
              </span>
              <span className="font-bold tabular-nums text-[var(--text-primary)]">
                {busFactor.topContributor
                  ? `@${busFactor.topContributor} (${busFactor.topContributorShare}%)`
                  : "—"}
              </span>
            </div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-[var(--text-secondary)]">
                Active Maintainers
              </span>
              <span className="font-bold tabular-nums text-[var(--text-primary)]">
                {busFactor.activeContributors}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          <RepoDetailCharts timeline={timeline} />
        </div>
      </div>

      {/* Repo Contributors & Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="surface-card p-5">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Repository Contributors
          </h2>
          <div
            tabIndex={0}
            role="region"
            aria-label="Repository contributors leaderboard"
            className="table-wrapper mt-4"
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th>Contributor</th>
                  <th>Score</th>
                  <th>PRs</th>
                  <th>Reviews</th>
                  <th>Commits</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-6 text-center text-xs text-[var(--text-secondary)]"
                    >
                      No contributors recorded yet.
                    </td>
                  </tr>
                ) : (
                  leaderboard.map((c) => (
                    <tr key={c.login}>
                      <td>
                        <Link
                          href={`/contributors/${c.login}`}
                          className="font-semibold text-[var(--text-primary)] hover:underline"
                        >
                          @{c.login}
                        </Link>
                      </td>
                      <td className="font-bold tabular-nums">
                        {formatScore(c.score)}
                      </td>
                      <td className="tabular-nums">{c.prs}</td>
                      <td className="tabular-nums">{c.reviews}</td>
                      <td className="tabular-nums">{c.commits}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="surface-card p-5">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Recent Scored Activity
          </h2>
          <div className="mt-4 divide-y divide-[var(--border-subtle)]">
            {recentEvents.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
                No recent events in this repository.
              </p>
            ) : (
              recentEvents.slice(0, 10).map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <EventTypeBadge type={ev.type} />
                      <Link
                        href={`/contributors/${ev.contributorLogin}`}
                        className="text-xs font-semibold text-[var(--text-primary)] hover:underline"
                      >
                        @{ev.contributorLogin}
                      </Link>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {formatRelativeTime(ev.occurredAt)}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
                      {ev.title}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <QualityBadge multiplier={ev.qualityMultiplier} />
                    <span className="text-xs font-bold tabular-nums text-[var(--text-primary)]">
                      +{formatScore(ev.finalScore)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
