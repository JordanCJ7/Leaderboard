import type { EventType, RepoTier } from "@prisma/client";
import type { RepoHealth } from "@/lib/queries/analytics";
import { cn, formatMultiplier } from "@/lib/utils";

export function QualityBadge({ multiplier }: { multiplier: number }) {
  const tone =
    multiplier >= 1.2
      ? "bg-emerald-500/15 text-[var(--accent-emerald)] ring-emerald-500/30"
      : multiplier >= 1.0
        ? "bg-sky-500/15 text-[var(--accent-primary)] ring-sky-500/30"
        : "bg-amber-500/15 text-[var(--accent-amber)] ring-amber-500/30";

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ring-1",
        tone
      )}
    >
      {formatMultiplier(multiplier)}
    </span>
  );
}

export function TierBadge({
  tier,
  showWeight = false,
}: {
  tier: RepoTier;
  showWeight?: boolean;
}) {
  const styles: Record<RepoTier, string> = {
    PRODUCTION:
      "bg-indigo-500/15 text-[var(--accent-secondary)] ring-indigo-500/30",
    COMMUNITY: "bg-sky-500/15 text-[var(--accent-primary)] ring-sky-500/30",
    ACADEMIC: "bg-slate-500/15 text-[var(--text-secondary)] ring-slate-500/30",
    EXCLUDED: "bg-rose-500/15 text-[var(--accent-rose)] ring-rose-500/30",
  };
  const labels: Record<RepoTier, string> = showWeight
    ? {
        PRODUCTION: "Production 1.5x",
        COMMUNITY: "Community 1.0x",
        ACADEMIC: "Academic 0.5x",
        EXCLUDED: "Excluded 0x",
      }
    : {
        PRODUCTION: "Production",
        COMMUNITY: "Community",
        ACADEMIC: "Academic",
        EXCLUDED: "Excluded",
      };

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1",
        styles[tier]
      )}
    >
      {labels[tier]}
    </span>
  );
}

export function HealthBadge({ health }: { health: RepoHealth }) {
  const styles: Record<RepoHealth, string> = {
    Active: "bg-emerald-500/15 text-[var(--accent-emerald)] ring-emerald-500/30",
    "Needs Review":
      "bg-amber-500/15 text-[var(--accent-amber)] ring-amber-500/30",
    Stale: "bg-slate-500/15 text-[var(--text-secondary)] ring-slate-500/30",
    Archived: "bg-rose-500/15 text-[var(--accent-rose)] ring-rose-500/30",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1",
        styles[health]
      )}
    >
      {health}
    </span>
  );
}

export function EventTypeBadge({ type }: { type: EventType }) {
  const map: Record<EventType, { label: string; cls: string }> = {
    PR_MERGED: {
      label: "PR Merged",
      cls: "bg-emerald-500/15 text-[var(--accent-emerald)] ring-emerald-500/30",
    },
    PR_OPENED: {
      label: "PR Opened",
      cls: "bg-sky-500/15 text-[var(--accent-primary)] ring-sky-500/30",
    },
    CODE_REVIEW: {
      label: "Code Review",
      cls: "bg-indigo-500/15 text-[var(--accent-secondary)] ring-indigo-500/30",
    },
    COMMIT: {
      label: "Commit",
      cls: "bg-slate-500/15 text-[var(--text-secondary)] ring-slate-500/30",
    },
    ISSUE_OPENED: {
      label: "Issue Opened",
      cls: "bg-amber-500/15 text-[var(--accent-amber)] ring-amber-500/30",
    },
    ISSUE_TRIAGED: {
      label: "Issue Triaged",
      cls: "bg-amber-500/15 text-[var(--accent-amber)] ring-amber-500/30",
    },
  };

  const item = map[type];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1",
        item.cls
      )}
    >
      {item.label}
    </span>
  );
}
