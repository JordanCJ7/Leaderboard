import Link from "next/link";
import {
  Activity,
  ExternalLink,
  FolderGit2,
  GitPullRequest,
  Lock,
  MessageSquareCode,
  Users,
} from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { getOrgPulseData, type TimeRange } from "@/lib/queries/analytics";
import { cn, formatRelativeTime, formatScore } from "@/lib/utils";
import { EventTypeBadge, QualityBadge } from "@/components/Badges";
import { DatabaseSetupNotice } from "@/components/DatabaseSetupNotice";
import { OrgPulseCharts } from "@/components/OrgPulseCharts";

export const dynamic = "force-dynamic";

const RANGES: Array<{ value: TimeRange; label: string }> = [
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
  { value: "90d", label: "90 Days" },
  { value: "all", label: "All-Time" },
];

export default async function OrgPulsePage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const sp = await searchParams;
  const range: TimeRange = ["7d", "30d", "90d", "all"].includes(sp.range ?? "")
    ? (sp.range as TimeRange)
    : "30d";

  const session = await getSession();
  const canViewPrivate = Boolean(session?.isOrgMember);
  const data = await getOrgPulseData(range, canViewPrivate);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            SLIIT SESC Organization Pulse
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Overall engineering velocity, code review culture, and live activity
            across all {data.kpis.totalRepos} organization repositories (including{" "}
            {data.kpis.privateReposCount} private).
          </p>
        </div>

        <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          {RANGES.map((r) => (
            <Link
              key={r.value}
              href={`/org?range=${r.value}`}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                range === r.value
                  ? "bg-sky-600 text-white"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {r.label}
            </Link>
          ))}
        </div>
      </div>

      {!data.dbReady ? (
        <DatabaseSetupNotice />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="surface-card p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Active Contributors</span>
                <Users className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {data.kpis.activeContributors}
              </p>
            </div>
            <div className="surface-card p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>PRs Merged</span>
                <GitPullRequest className="h-4 w-4 text-[var(--accent-emerald)]" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {data.kpis.prsMerged}
              </p>
            </div>
            <div className="surface-card p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Code Reviews</span>
                <MessageSquareCode className="h-4 w-4 text-[var(--accent-secondary)]" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {data.kpis.reviewsCompleted}
              </p>
            </div>
            <div className="surface-card p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Active Repos</span>
                <FolderGit2 className="h-4 w-4 text-[var(--accent-amber)]" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {data.kpis.activeReposCount}{" "}
                <span className="text-xs font-normal text-[var(--text-secondary)]">
                  / {data.kpis.totalRepos}
                </span>
              </p>
            </div>
            <div className="surface-card p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Org Avg Quality</span>
                <Activity className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              </div>
              <div className="mt-2">
                <QualityBadge multiplier={data.kpis.avgQualityMultiplier} />
              </div>
            </div>
          </div>

          {/* Org Quality by Factor */}
          <div className="surface-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Organization Quality by Factor
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Average quality multiplier broken down across PR delivery, code reviews, commits, and issues
                </p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                {
                  label: "PR Quality",
                  value: data.kpis.qualityByFactor.pr,
                  count: data.kpis.qualityByFactor.counts.pr,
                  unit: "PRs",
                },
                {
                  label: "Review Quality",
                  value: data.kpis.qualityByFactor.review,
                  count: data.kpis.qualityByFactor.counts.review,
                  unit: "reviews",
                },
                {
                  label: "Commit Quality",
                  value: data.kpis.qualityByFactor.commit,
                  count: data.kpis.qualityByFactor.counts.commit,
                  unit: "commits",
                },
                {
                  label: "Issue Quality",
                  value: data.kpis.qualityByFactor.issue,
                  count: data.kpis.qualityByFactor.counts.issue,
                  unit: "issues",
                },
              ].map((factor) => (
                <div key={factor.label} className="surface-elevated p-3.5">
                  <div className="text-xs font-medium text-[var(--text-secondary)]">
                    {factor.label}
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    {factor.value !== null ? (
                      <QualityBadge multiplier={factor.value} />
                    ) : (
                      <span className="text-xs font-medium text-[var(--text-muted)]">
                        No data
                      </span>
                    )}
                    <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                      {factor.count} {factor.unit}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <OrgPulseCharts
            timeline={data.timeline}
            typeMix={data.typeMix}
            languages={data.languages}
          />

          {/* Live Org Activity Feed */}
          <div className="surface-card p-5">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Recent Organization Activity Feed
            </h2>
            <div className="mt-4 divide-y divide-[var(--border-subtle)]">
              {data.recentFeed.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
                  No recent events recorded.
                </p>
              ) : (
                data.recentFeed.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-start gap-3">
                      {item.contributorAvatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.contributorAvatar}
                          alt={item.contributorLogin}
                          className="mt-0.5 h-8 w-8 rounded-full"
                        />
                      ) : (
                        <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-xs font-bold">
                          {item.contributorLogin.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/contributors/${item.contributorLogin}`}
                            className="text-sm font-semibold text-[var(--text-primary)] hover:underline"
                          >
                            @{item.contributorLogin}
                          </Link>
                          <EventTypeBadge type={item.type} />
                          <span className="text-xs text-[var(--text-secondary)]">
                            in{" "}
                            <span className="font-medium text-[var(--text-primary)]">
                              {item.repositoryName}
                            </span>
                          </span>
                          <span className="text-xs text-[var(--text-muted)]">
                            {formatRelativeTime(item.occurredAt)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                          {item.isPrivateRepo && !item.url && (
                            <Lock
                              className="h-3 w-3 text-[var(--accent-amber)]"
                              aria-hidden="true"
                            />
                          )}
                          {item.url ? (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 hover:text-[var(--accent-primary)] hover:underline"
                            >
                              {item.title}
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          ) : (
                            <span>{item.title}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <QualityBadge multiplier={item.qualityMultiplier} />
                      <span className="rounded-md bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-bold tabular-nums text-[var(--text-primary)]">
                        +{formatScore(item.finalScore)} pts
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
