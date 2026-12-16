"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { RepoTier } from "@prisma/client";
import {
  GitFork,
  GitPullRequest,
  Lock,
  Search,
  Star,
  Users,
} from "lucide-react";
import type { RepoHealth } from "@/lib/queries/analytics";
import { cn, formatRelativeTime, formatScore } from "@/lib/utils";
import { HealthBadge, QualityBadge, TierBadge } from "./Badges";

export interface RepoCardItem {
  id: string;
  name: string;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  language: string | null;
  isPrivate: boolean;
  isArchived: boolean;
  tier: RepoTier;
  tierWeight: number;
  starsCount: number;
  forksCount: number;
  openIssuesCount: number;
  openPrsCount: number;
  lastPushedAt: string | null;
  health: RepoHealth;
  totalScore: number;
  avgQualityMultiplier: number;
  eventsCount: number;
  contributorsCount: number;
}

export function ReposClient({
  repositories,
  hiddenPrivateCount,
}: {
  repositories: RepoCardItem[];
  hiddenPrivateCount: number;
}) {
  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState<string>("ALL");
  const [healthFilter, setHealthFilter] = useState<string>("ALL");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return repositories.filter((repo) => {
      if (tierFilter !== "ALL" && repo.tier !== tierFilter) return false;
      if (healthFilter !== "ALL" && repo.health !== healthFilter) return false;
      if (
        q &&
        !repo.name.toLowerCase().includes(q) &&
        !(repo.description?.toLowerCase().includes(q) ?? false)
      ) {
        return false;
      }
      return true;
    });
  }, [repositories, search, tierFilter, healthFilter]);

  return (
    <div className="space-y-5">
      {hiddenPrivateCount > 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 text-[var(--text-primary)]">
            <Lock className="h-4 w-4 shrink-0 text-[var(--accent-amber)]" aria-hidden="true" />
            <span>
              <strong>{hiddenPrivateCount} private repositories</strong> are
              included in member scores and org totals, but hidden from public
              listings.
            </span>
          </div>
          <a
            href="/api/auth/login"
            className="shrink-0 font-semibold text-[var(--accent-primary)] hover:underline"
          >
            Sign in with GitHub (SESC Members) →
          </a>
        </div>
      )}

      <div className="surface-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by repository tier"
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
          >
            <option value="ALL">All Tiers</option>
            <option value="PRODUCTION">Production (1.5x)</option>
            <option value="COMMUNITY">Community (1.0x)</option>
            <option value="ACADEMIC">Academic (0.5x)</option>
            <option value="EXCLUDED">Excluded (0x)</option>
          </select>

          <select
            aria-label="Filter by repository health"
            value={healthFilter}
            onChange={(e) => setHealthFilter(e.target.value)}
            className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
          >
            <option value="ALL">All Health States</option>
            <option value="Active">Active</option>
            <option value="Needs Review">Needs Review</option>
            <option value="Stale">Stale</option>
            <option value="Archived">Archived</option>
          </select>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter repositories..."
            aria-label="Filter repositories by name or description"
            className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] sm:w-56"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.length === 0 ? (
          <div className="surface-card col-span-full py-12 text-center text-sm text-[var(--text-secondary)]">
            No repositories match the selected filters.
          </div>
        ) : (
          filtered.map((repo) => (
            <Link
              key={repo.id}
              href={`/repos/${repo.name}`}
              className="surface-card flex flex-col justify-between p-5 transition-colors hover:border-[var(--border-strong)]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {repo.isPrivate && (
                        <Lock
                          className="h-3.5 w-3.5 shrink-0 text-[var(--accent-amber)]"
                          aria-label="Private repository"
                        />
                      )}
                      <h2 className="truncate text-base font-bold text-[var(--text-primary)]">
                        {repo.name}
                      </h2>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                      {repo.description || "No description provided."}
                    </p>
                  </div>
                  <HealthBadge health={repo.health} />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <TierBadge tier={repo.tier} />
                  {repo.language && (
                    <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      {repo.language}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-5 space-y-3 border-t border-[var(--border-subtle)] pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">
                    Total Repo Impact
                  </span>
                  <div className="flex items-center gap-2">
                    <QualityBadge multiplier={repo.avgQualityMultiplier} />
                    <span className="font-bold tabular-nums text-[var(--text-primary)]">
                      {formatScore(repo.totalScore)} pts
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3" aria-hidden="true" />
                    {repo.contributorsCount}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <GitPullRequest className="h-3 w-3" aria-hidden="true" />
                    {repo.openPrsCount} open PRs
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Star className="h-3 w-3" aria-hidden="true" />
                    {repo.starsCount}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <GitFork className="h-3 w-3" aria-hidden="true" />
                    {repo.forksCount}
                  </span>
                  <span className={cn("text-[var(--text-muted)]")}>
                    {formatRelativeTime(repo.lastPushedAt)}
                  </span>
                </div>
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
