"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function RepoDetailCharts({
  timeline,
}: {
  timeline: Array<{ date: string; score: number; count: number }>;
}) {
  return (
    <div className="surface-card p-5">
      <h2 className="text-sm font-semibold text-[var(--text-primary)]">
        Repository Activity &amp; Score Velocity
      </h2>
      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
        Daily weighted contribution points earned in this repository
      </p>
      <div className="mt-4 h-64 w-full">
        {timeline.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
            No timeline events yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={timeline}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(148,163,184,0.18)"
              />
              <XAxis dataKey="date" tick={{ fill: "#94a3b8", fontSize: 11 }} />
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
                dataKey="score"
                name="Impact Score"
                stroke="#38bdf8"
                fill="#38bdf8"
                fillOpacity={0.28}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
