"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function OrgPulseCharts({
  timeline,
  typeMix,
  languages,
}: {
  timeline: Array<{
    date: string;
    prs: number;
    reviews: number;
    commits: number;
    issues: number;
  }>;
  typeMix: Array<{ name: string; count: number }>;
  languages: Array<{ language: string; count: number }>;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="surface-card p-5 lg:col-span-2">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Organization Activity Velocity
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Daily PRs merged, code reviews, commits, and issues across public &amp;
          private repos
        </p>
        <div className="mt-4 h-72 w-full">
          {timeline.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
              No activity timeline data in this window.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeline}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148,163,184,0.18)"
                />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                />
                <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0e1424",
                    border: "1px solid #1f2b47",
                    borderRadius: "0.5rem",
                    fontSize: "12px",
                    color: "#f1f5f9",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="prs"
                  name="PRs Merged"
                  stackId="1"
                  stroke="#34d399"
                  fill="#34d399"
                  fillOpacity={0.35}
                />
                <Area
                  type="monotone"
                  dataKey="reviews"
                  name="Reviews"
                  stackId="1"
                  stroke="#818cf8"
                  fill="#818cf8"
                  fillOpacity={0.35}
                />
                <Area
                  type="monotone"
                  dataKey="commits"
                  name="Commits"
                  stackId="1"
                  stroke="#38bdf8"
                  fill="#38bdf8"
                  fillOpacity={0.25}
                />
                <Area
                  type="monotone"
                  dataKey="issues"
                  name="Issues"
                  stackId="1"
                  stroke="#fbbf24"
                  fill="#fbbf24"
                  fillOpacity={0.25}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="space-y-6">
        <div className="surface-card p-5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Contribution Mix
          </h2>
          <div className="mt-4 h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={typeMix}>
                <XAxis
                  dataKey="name"
                  tick={{ fill: "#94a3b8", fontSize: 10 }}
                />
                <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0e1424",
                    border: "1px solid #1f2b47",
                    borderRadius: "0.5rem",
                    fontSize: "12px",
                    color: "#f1f5f9",
                  }}
                />
                <Bar dataKey="count" fill="#38bdf8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card p-5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Tech Stack Across Org
          </h2>
          <div className="mt-3 space-y-2">
            {languages.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                No repository language metadata yet.
              </p>
            ) : (
              languages.map((l) => (
                <div
                  key={l.language}
                  className="flex items-center justify-between text-xs"
                >
                  <span className="font-medium text-[var(--text-primary)]">
                    {l.language}
                  </span>
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    {l.count} {l.count === 1 ? "repo" : "repos"}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
