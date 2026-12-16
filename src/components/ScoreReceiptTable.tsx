import { ExternalLink, Lock } from "lucide-react";
import type { ReceiptEventItem } from "@/lib/queries/analytics";
import { cn, formatRelativeTime, formatScore } from "@/lib/utils";
import { EventTypeBadge, QualityBadge, TierBadge } from "./Badges";

export function ScoreReceiptTable({
  events,
}: {
  events: ReceiptEventItem[];
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Transparent Score Receipt
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Every point is auditable via{" "}
            <code className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5">
              Base × Quality × Repo Tier × Anti-Gaming
            </code>
          </p>
        </div>
        <span className="text-xs text-[var(--text-secondary)]">
          Showing latest {events.length} scored activities
        </span>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="score-receipt-caption"
        className="table-wrapper"
      >
        <table className="data-table">
          <caption id="score-receipt-caption" className="sr-only">
            Itemized contribution score receipt with deterministic quality rule breakdown
          </caption>
          <thead>
            <tr>
              <th>Activity</th>
              <th>Repository</th>
              <th>Quality Heuristics Applied</th>
              <th>Formula</th>
              <th>Score</th>
            </tr>
          </thead>
          <tbody>
            {events.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="py-8 text-center text-sm text-[var(--text-secondary)]"
                >
                  No contribution events recorded yet.
                </td>
              </tr>
            ) : (
              events.map((ev) => (
                <tr key={ev.id}>
                  <td className="max-w-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <EventTypeBadge type={ev.type} />
                      <span className="text-xs text-[var(--text-muted)]">
                        {formatRelativeTime(ev.occurredAt)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                      {ev.isPrivateRepo && !ev.url && (
                        <Lock
                          className="h-3.5 w-3.5 shrink-0 text-[var(--accent-amber)]"
                          aria-label="Private repository activity"
                        />
                      )}
                      {ev.url ? (
                        <a
                          href={ev.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:text-[var(--accent-primary)] hover:underline"
                        >
                          <span className="line-clamp-2">{ev.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="line-clamp-2">{ev.title}</span>
                      )}
                    </div>
                  </td>

                  <td>
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {ev.repositoryName}
                      </div>
                      <TierBadge tier={ev.repositoryTier} />
                    </div>
                  </td>

                  <td className="max-w-xs">
                    <div className="flex flex-wrap gap-1">
                      {ev.qualityBreakdown.map((rule, i) => (
                        <span
                          key={`${ev.id}-${rule.code}-${i}`}
                          className={cn(
                            "inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium",
                            rule.kind === "bonus"
                              ? "bg-emerald-500/15 text-[var(--accent-emerald)]"
                              : rule.kind === "penalty"
                                ? "bg-rose-500/15 text-[var(--accent-rose)]"
                                : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                          )}
                        >
                          {rule.delta !== 0
                            ? `${rule.delta > 0 ? "+" : ""}${rule.delta.toFixed(2)} `
                            : ""}
                          {rule.label}
                        </span>
                      ))}
                    </div>
                  </td>

                  <td className="whitespace-nowrap font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                    <div className="flex items-center gap-1.5">
                      <span>{ev.basePoints}</span>
                      <span>×</span>
                      <QualityBadge multiplier={ev.qualityMultiplier} />
                      <span>× {ev.repoTierWeight}</span>
                      {ev.antiGamingFactor < 1 && (
                        <span className="text-[var(--accent-amber)]">
                          × {ev.antiGamingFactor}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="font-bold tabular-nums text-[var(--text-primary)]">
                    +{formatScore(ev.finalScore)}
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
