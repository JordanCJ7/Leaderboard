"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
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

export function OrgPulseCharts({
  timeline,
  typeMix,
  tierMix,
  qualityTrend,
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
  tierMix: Array<{ tier: string; score: number; events: number }>;
  qualityTrend: Array<{ date: string; avgQuality: number }>;
  languages: Array<{ language: string; count: number }>;
}) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="surface-card p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Activity Over Time
          </h2>
          <div className="mt-4 h-72 w-full">
            {timeline.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
                No activity in this window.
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

        <div className="space-y-6">
          <div className="surface-card p-5">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Activity Mix
            </h2>
            <div className="mt-4 h-36 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={typeMix}>
                  <XAxis
                    dataKey="name"
                    tick={{ fill: "#94a3b8", fontSize: 10 }}
                  />
                  <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="count" fill="#38bdf8" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="surface-card p-5">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Languages
            </h2>
            <div className="mt-3 h-36 w-full">
              {languages.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
                  No language data yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={languages.slice(0, 6)}
                    layout="vertical"
                    margin={{ left: 6, right: 12 }}
                  >
                    <XAxis
                      type="number"
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                    />
                    <YAxis
                      type="category"
                      dataKey="language"
                      width={78}
                      tick={{ fill: "#94a3b8", fontSize: 10 }}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar
                      dataKey="count"
                      name="Repos"
                      fill="#818cf8"
                      radius={[0, 5, 5, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="surface-card p-5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Score by Repo Tier
          </h2>
          <div className="mt-4 h-52 w-full">
            {tierMix.every((item) => item.score === 0) ? (
              <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
                No tier score data in this window.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tierMix}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148,163,184,0.15)"
                  />
                  <XAxis
                    dataKey="tier"
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                  />
                  <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar
                    dataKey="score"
                    name="Score"
                    fill="#34d399"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="surface-card p-5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Quality Trend
          </h2>
          <div className="mt-4 h-52 w-full">
            {qualityTrend.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
                No quality trend data in this window.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={qualityTrend}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148,163,184,0.15)"
                  />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                  />
                  <YAxis
                    domain={[0.5, 1.5]}
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Line
                    type="monotone"
                    dataKey="avgQuality"
                    name="Avg Quality"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
