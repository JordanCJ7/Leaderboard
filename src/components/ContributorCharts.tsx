"use client";

import {
  Bar,
  BarChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function ContributorCharts({
  radarData,
  repoDistribution,
}: {
  radarData: Array<{ metric: string; value: number }>;
  repoDistribution: Array<{ name: string; score: number }>;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="surface-card p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Engineering Competency Radar
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Balanced profile across delivery, code review, triage, and quality
        </p>
        <div className="mt-4 h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={radarData}>
              <PolarGrid stroke="rgba(148, 163, 184, 0.25)" />
              <PolarAngleAxis
                dataKey="metric"
                tick={{ fill: "#94a3b8", fontSize: 11 }}
              />
              <Radar
                name="Score"
                dataKey="value"
                stroke="#38bdf8"
                fill="#38bdf8"
                fillOpacity={0.28}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0e1424",
                  border: "1px solid #1f2b47",
                  borderRadius: "0.5rem",
                  fontSize: "12px",
                  color: "#f1f5f9",
                }}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="surface-card p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Impact by Repository
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Points earned across SLIIT SESC repositories
        </p>
        <div className="mt-4 h-64 w-full">
          {repoDistribution.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
              No repository data yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={repoDistribution}
                layout="vertical"
                margin={{ left: 10, right: 16 }}
              >
                <XAxis type="number" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={130}
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0e1424",
                    border: "1px solid #1f2b47",
                    borderRadius: "0.5rem",
                    fontSize: "12px",
                    color: "#f1f5f9",
                  }}
                />
                <Bar dataKey="score" fill="#818cf8" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
