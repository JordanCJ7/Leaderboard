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

const TOOLTIP_STYLE = {
  backgroundColor: "#0e1424",
  border: "1px solid #1f2b47",
  borderRadius: "0.5rem",
  fontSize: "12px",
  color: "#f1f5f9",
};

export function LeaderboardCharts({
  dailyActivity,
  activityMix,
}: {
  dailyActivity: Array<{
    date: string;
    prs: number;
    reviews: number;
    commits: number;
    issues: number;
  }>;
  activityMix: Array<{ name: string; count: number }>;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className="surface-card p-4 lg:col-span-2">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Activity Trend
        </h2>
        <div className="mt-3 h-52 w-full">
          {dailyActivity.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
              No activity in this window.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyActivity}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148,163,184,0.18)"
                />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                />
                <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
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

      <div className="surface-card p-4">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Activity Mix
        </h2>
        <div className="mt-3 h-52 w-full">
          {activityMix.every((item) => item.count === 0) ? (
            <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
              No activity in this window.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={activityMix}
                layout="vertical"
                margin={{ left: 8, right: 16 }}
              >
                <XAxis type="number" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={78}
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" fill="#38bdf8" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
