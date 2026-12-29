"use client";

import { useMemo } from "react";
import {
  Activity,
  AlertCircle,
  FolderGit2,
  GitPullRequest,
  Trophy,
} from "lucide-react";
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { RepoCardItem } from "./ReposClient";
import { formatScore } from "@/lib/utils";

const TOOLTIP_STYLE = {
  backgroundColor: "#0e1424",
  border: "1px solid #1f2b47",
  borderRadius: "0.5rem",
  fontSize: "12px",
  color: "#f1f5f9",
};

export function ReposCharts({
  repositories,
}: {
  repositories: RepoCardItem[];
}) {
  const { kpis, topRepos, healthMix } = useMemo(() => {
    let active = 0;
    let needsReview = 0;
    let stale = 0;
    let archived = 0;
    let openPrs = 0;
    let totalScore = 0;

    for (const repo of repositories) {
      openPrs += repo.openPrsCount;
      totalScore += repo.totalScore;
      if (repo.health === "Active") active += 1;
      else if (repo.health === "Needs Review") needsReview += 1;
      else if (repo.health === "Stale") stale += 1;
      else if (repo.health === "Archived") archived += 1;
    }

    const top = [...repositories]
      .sort((a, b) => b.totalScore - a.totalScore)
      .slice(0, 6)
      .map((r) => ({ name: r.name, score: r.totalScore }));

    return {
      kpis: {
        total: repositories.length,
        active,
        needsReview,
        openPrs,
        totalScore: Number(totalScore.toFixed(1)),
      },
      topRepos: top,
      healthMix: [
        { state: "Active", count: active },
        { state: "Needs Review", count: needsReview },
        { state: "Stale", count: stale },
        { state: "Archived", count: archived },
      ],
    };
  }, [repositories]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Total Repos</span>
            <FolderGit2 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">{kpis.total}</p>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Active</span>
            <Activity className="h-4 w-4 text-[var(--accent-emerald)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">{kpis.active}</p>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Needs Review</span>
            <AlertCircle className="h-4 w-4 text-[var(--accent-amber)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {kpis.needsReview}
          </p>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Open PRs</span>
            <GitPullRequest className="h-4 w-4 text-[var(--accent-secondary)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">{kpis.openPrs}</p>
        </div>
        <div className="surface-card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Total Score</span>
            <Trophy className="h-4 w-4 text-[var(--accent-amber)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {formatScore(kpis.totalScore)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="surface-card p-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Top Repositories by Score
          </h2>
          <div className="mt-3 h-52 w-full">
            {topRepos.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
                No repository scores yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topRepos}
                  layout="vertical"
                  margin={{ left: 10, right: 16 }}
                >
                  <XAxis
                    type="number"
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={130}
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="score" fill="#38bdf8" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="surface-card p-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Repository Health
          </h2>
          <div className="mt-3 h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={healthMix}>
                <XAxis
                  dataKey="state"
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                />
                <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" fill="#34d399" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
