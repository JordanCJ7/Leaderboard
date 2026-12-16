"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  Award,
  GitCommitHorizontal,
  GitPullRequest,
  Lock,
  MessageSquareCode,
  Search,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import type {
  LeaderboardEntry,
  LeaderboardResponse,
  LeaderboardTrack,
  TimeRange,
} from "@/lib/queries/analytics";
import { cn, formatRelativeTime, formatScore } from "@/lib/utils";
import { QualityBadge } from "./Badges";

const RANGES: Array<{ value: TimeRange; label: string }> = [
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
  { value: "90d", label: "90 Days" },
  { value: "all", label: "All-Time" },
];

const TRACKS: Array<{ value: LeaderboardTrack; label: string }> = [
  { value: "overall", label: "Overall" },
  { value: "builders", label: "PR Builders" },
  { value: "reviewers", label: "Code Reviewers" },
  { value: "maintainers", label: "Issue Maintainers" },
  { value: "quality", label: "Quality Leaders" },
];

export function LeaderboardClient({
  initialData,
  canViewPrivate,
}: {
  initialData: LeaderboardResponse;
  canViewPrivate: boolean;
}) {
  const [data, setData] = useState<LeaderboardResponse>(initialData);
  const [range, setRange] = useState<TimeRange>(initialData.range);
  const [track, setTrack] = useState<LeaderboardTrack>(initialData.track);
  const [search, setSearch] = useState("");
  const [isPending, startTransition] = useTransition();

  function fetchLeaderboard(
    nextRange: TimeRange,
    nextTrack: LeaderboardTrack,
    nextSearch: string
  ) {
    setRange(nextRange);
    setTrack(nextTrack);
    startTransition(async () => {
      const params = new URLSearchParams({
        range: nextRange,
        track: nextTrack,
        ...(nextSearch.trim() ? { search: nextSearch.trim() } : {}),
      });
      const res = await fetch(`/api/leaderboard?${params.toString()}`);
      if (res.ok) {
        const json = (await res.json()) as LeaderboardResponse;
        setData(json);
      }
    });
  }

  const topThree = data.entries.slice(0, 3);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
            <span>Active Contributors</span>
            <Users className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {data.summary.totalContributors}
          </p>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
            <span>Total Impact Score</span>
            <Trophy className="h-4 w-4 text-[var(--accent-amber)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {formatScore(data.summary.totalScore)}
          </p>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
            <span>Scored Activities</span>
            <Sparkles className="h-4 w-4 text-[var(--accent-emerald)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {data.summary.totalEvents}
          </p>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
            <span>Last Org Sync</span>
            <Lock className="h-4 w-4 text-[var(--accent-secondary)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
            {formatRelativeTime(data.summary.lastSyncedAt)}
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {canViewPrivate
              ? "Private repos visible (SESC Member)"
              : "Private repo scores counted, details masked"}
          </p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="surface-card flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Leaderboard tracks">
          {TRACKS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={track === t.value}
              onClick={() => fetchLeaderboard(range, t.value, search)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                track === t.value
                  ? "bg-sky-600 text-white"
                  : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
            {RANGES.map((r) => (
              <button
                key={r.value}
                type="button"
                onClick={() => fetchLeaderboard(r.value, track, search)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  range === r.value
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                const val = e.target.value;
                setSearch(val);
                fetchLeaderboard(range, track, val);
              }}
              placeholder="Search member..."
              aria-label="Search contributor by GitHub handle or name"
              className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none sm:w-48"
            />
          </div>
        </div>
      </div>

      {/* Top 3 Podium */}
      {topThree.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {topThree.map((entry: LeaderboardEntry, idx: number) => {
            const medalColors = [
              "border-amber-500/40 bg-amber-500/5",
              "border-slate-400/40 bg-slate-400/5",
              "border-orange-500/40 bg-orange-500/5",
            ];
            return (
              <Link
                key={entry.login}
                href={`/contributors/${entry.login}`}
                className={cn(
                  "surface-card block p-5 transition-transform hover:-translate-y-0.5",
                  medalColors[idx]
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {entry.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={entry.avatarUrl}
                        alt={entry.login}
                        className="h-12 w-12 rounded-full ring-2 ring-[var(--border-strong)]"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-sm font-bold">
                        {entry.login.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-1.5">
                        <Award
                          className={cn(
                            "h-4 w-4",
                            idx === 0
                              ? "text-amber-400"
                              : idx === 1
                                ? "text-slate-300"
                                : "text-orange-400"
                          )}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Rank #{entry.rank}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[var(--text-primary)]">
                        {entry.name || entry.login}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)]">
                        @{entry.login}
                      </p>
                    </div>
                  </div>
                  <QualityBadge multiplier={entry.avgQualityMultiplier} />
                </div>

                <div className="mt-4 flex items-baseline justify-between border-t border-[var(--border-subtle)] pt-3">
                  <div>
                    <span className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
                      {formatScore(entry.totalScore)}
                    </span>
                    <span className="ml-1 text-xs text-[var(--text-secondary)]">
                      pts
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)] tabular-nums">
                    <span title="Merged PRs">{entry.prsMerged} PRs</span>
                    <span title="Code Reviews">{entry.reviewsCount} Rev</span>
                    <span title="Commits">{entry.commitsCount} Cmt</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Ranked Table */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="leaderboard-table-caption"
        className={cn("table-wrapper", isPending && "opacity-75")}
      >
        <table className="data-table">
          <caption id="leaderboard-table-caption" className="sr-only">
            SLIIT SESC Contributor Leaderboard ranked by transparent deterministic score
          </caption>
          <thead>
            <tr>
              <th>Rank</th>
              <th>Contributor</th>
              <th>Score</th>
              <th>Avg Quality</th>
              <th>
                <span className="inline-flex items-center gap-1">
                  <GitPullRequest className="h-3.5 w-3.5" aria-hidden="true" />
                  PRs Merged
                </span>
              </th>
              <th>
                <span className="inline-flex items-center gap-1">
                  <MessageSquareCode className="h-3.5 w-3.5" aria-hidden="true" />
                  Reviews
                </span>
              </th>
              <th>
                <span className="inline-flex items-center gap-1">
                  <GitCommitHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  Commits
                </span>
              </th>
              <th>Issues</th>
              <th>Top Repo</th>
              <th>Receipt</th>
            </tr>
          </thead>
          <tbody>
            {data.entries.length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="py-10 text-center text-sm text-[var(--text-secondary)]"
                >
                  No matching contributions found for this timeframe.
                </td>
              </tr>
            ) : (
              data.entries.map((entry) => (
                <tr key={entry.login}>
                  <th
                    scope="row"
                    className="font-bold tabular-nums text-[var(--text-primary)]"
                  >
                    #{entry.rank}
                  </th>
                  <td>
                    <Link
                      href={`/contributors/${entry.login}`}
                      className="flex items-center gap-2.5 hover:underline"
                    >
                      {entry.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={entry.avatarUrl}
                          alt={entry.login}
                          className="h-8 w-8 rounded-full"
                        />
                      ) : (
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-xs font-bold">
                          {entry.login.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          {entry.name || entry.login}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          @{entry.login}
                        </div>
                      </div>
                    </Link>
                  </td>
                  <td className="font-bold tabular-nums text-[var(--text-primary)]">
                    {formatScore(entry.totalScore)}
                  </td>
                  <td>
                    <QualityBadge multiplier={entry.avgQualityMultiplier} />
                  </td>
                  <td className="tabular-nums">{entry.prsMerged}</td>
                  <td className="tabular-nums">{entry.reviewsCount}</td>
                  <td className="tabular-nums">{entry.commitsCount}</td>
                  <td className="tabular-nums">{entry.issuesCount}</td>
                  <td className="max-w-[160px] truncate text-xs text-[var(--text-secondary)]">
                    {entry.topRepo ?? "—"}
                  </td>
                  <td>
                    <Link
                      href={`/contributors/${entry.login}`}
                      className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--accent-primary)] hover:border-[var(--accent-primary)]"
                    >
                      Inspect
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
