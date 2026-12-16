"use client";

import { useState } from "react";
import type { RepoTier } from "@prisma/client";
import {
  Calculator,
  Download,
  RefreshCw,
  Save,
  Settings2,
} from "lucide-react";
import type { ScoringWeights } from "@/lib/scoring/config";
import { formatRelativeTime } from "@/lib/utils";
import { TierBadge } from "./Badges";

interface AdminRepo {
  id: string;
  name: string;
  isPrivate: boolean;
  isArchived: boolean;
  tier: RepoTier;
  tierWeight: number;
}

interface AdminSyncLog {
  id: string;
  source: string;
  status: string;
  eventsProcessed: number;
  reposProcessed: number;
  message: string | null;
  startedAt: string;
  finishedAt: string | null;
}

function sanitizeLogMessage(msg: string | null): string {
  if (!msg) return "Completed";
  if (msg.includes("Can't reach database server") || msg.includes("P1001")) {
    return "Database connection dropped mid-sync. Click Sync again to resume.";
  }
  if (msg.includes("connection pool") || msg.includes("P2024")) {
    return "Database connection pool timed out. Click Sync again to resume.";
  }
  if (
    msg.includes("Invalid `__TURBOPACK__") ||
    msg.includes("→ ") ||
    msg.includes("externalId =") ||
    msg.includes("Id = `pr:")
  ) {
    return "Sync interrupted by a database connection error. Click Sync again to resume.";
  }
  return msg;
}

export function AdminDashboardClient({
  initialRepos,
  initialWeights,
  initialLogs,
}: {
  initialRepos: AdminRepo[];
  initialWeights: ScoringWeights;
  initialLogs: AdminSyncLog[];
}) {
  const [repos, setRepos] = useState<AdminRepo[]>(initialRepos);
  const [weights, setWeights] = useState<ScoringWeights>(initialWeights);
  const [syncWindow, setSyncWindow] = useState<"90" | "365" | "all">("90");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleTierChange(repoId: string, tier: RepoTier) {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/repos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: repoId, tier }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update repo tier");
      setRepos((prev) =>
        prev.map((r) =>
          r.id === repoId
            ? { ...r, tier, tierWeight: json.repository.tierWeight }
            : r
        )
      );
      setStatusMsg(
        `Updated tier for ${json.repository.name}. Click "Recalculate All Scores" to apply retroactively.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveWeights() {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          basePoints: weights.basePoints,
          repoTiers: weights.repoTiers,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save weights");
      setWeights(json.weights);
      setStatusMsg(
        "Scoring weights saved. Click Recalculate All Scores to update historical events."
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleRecalculate() {
    setBusy(true);
    setStatusMsg("Recalculating all historical events...");
    try {
      const res = await fetch("/api/admin/recalculate", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Recalculation failed");
      setStatusMsg(
        `Successfully recalculated ${json.eventsRecalculated} contribution events.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Recalculation failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleManualSync() {
    setBusy(true);
    const label =
      syncWindow === "all"
        ? "all-time"
        : syncWindow === "365"
          ? "1 year"
          : "90 days";
    setStatusMsg(`Syncing sliitsesc repositories (${label}) from GitHub...`);
    try {
      const res = await fetch("/api/admin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lookbackDays: syncWindow === "all" ? "all" : Number(syncWindow),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "GitHub sync failed");
      setStatusMsg(
        `Synced ${json.reposProcessed} repositories and ${json.eventsProcessed} events (${label}).`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Action Bar */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Sync lookback window"
            value={syncWindow}
            disabled={busy}
            onChange={(e) =>
              setSyncWindow(e.target.value as "90" | "365" | "all")
            }
            className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="90">Last 90 Days</option>
            <option value="365">Last 1 Year</option>
            <option value="all">All-Time</option>
          </select>

          <button
            type="button"
            disabled={busy}
            onClick={handleManualSync}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Sync GitHub Org
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={handleRecalculate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            Recalculate All Scores
          </button>

          <a
            href="/api/admin/export?range=90d"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV (90d)
          </a>
        </div>

        {statusMsg && (
          <p className="text-xs font-medium text-[var(--accent-primary)]">
            {statusMsg}
          </p>
        )}
      </div>

      {/* Scoring Weights Editor */}
      <div className="surface-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Scoring Weights Configuration
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleSaveWeights}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            Save Weights
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { key: "PR_MERGED", label: "PR Merged Base" },
            { key: "CODE_REVIEW_SUBSTANTIVE", label: "Substantive Review" },
            { key: "COMMIT", label: "Commit Base" },
            { key: "ISSUE_OPENED_DETAILED", label: "Detailed Issue" },
          ].map((field) => {
            const k = field.key as keyof ScoringWeights["basePoints"];
            return (
              <label key={field.key} className="block space-y-1 text-xs">
                <span className="font-medium text-[var(--text-secondary)]">
                  {field.label}
                </span>
                <input
                  type="number"
                  value={weights.basePoints[k]}
                  onChange={(e) =>
                    setWeights((prev) => ({
                      ...prev,
                      basePoints: {
                        ...prev.basePoints,
                        [k]: Number(e.target.value) || 0,
                      },
                    }))
                  }
                  className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--text-primary)]"
                />
              </label>
            );
          })}
        </div>
      </div>

      {/* Repo Tier Governance */}
      <div className="surface-card p-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          Repository Tier Weights
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Assign Production (1.5x), Community (1.0x), Academic (0.5x), or
          Excluded (0x) per repository.
        </p>

        <div
          tabIndex={0}
          role="region"
          aria-label="Repository tier configuration table"
          className="table-wrapper mt-4"
        >
          <table className="data-table">
            <thead>
              <tr>
                <th>Repository</th>
                <th>Visibility</th>
                <th>Current Tier</th>
                <th>Change Tier</th>
              </tr>
            </thead>
            <tbody>
              {repos.map((repo) => (
                <tr key={repo.id}>
                  <td className="font-semibold text-[var(--text-primary)]">
                    {repo.name}
                  </td>
                  <td className="text-xs text-[var(--text-secondary)]">
                    {repo.isPrivate ? "Private" : "Public"}
                  </td>
                  <td>
                    <TierBadge tier={repo.tier} />
                  </td>
                  <td>
                    <select
                      aria-label={`Tier for ${repo.name}`}
                      value={repo.tier}
                      disabled={busy}
                      onChange={(e) =>
                        handleTierChange(repo.id, e.target.value as RepoTier)
                      }
                      className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)]"
                    >
                      <option value="PRODUCTION">Production (1.5x)</option>
                      <option value="COMMUNITY">Community (1.0x)</option>
                      <option value="ACADEMIC">Academic (0.5x)</option>
                      <option value="EXCLUDED">Excluded (0.0x)</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sync Logs */}
      <div className="surface-card p-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          Recent Sync &amp; Recalculation History
        </h2>
        <div className="mt-3 divide-y divide-[var(--border-subtle)] text-xs">
          {initialLogs.length === 0 ? (
            <p className="py-4 text-[var(--text-secondary)]">No sync logs yet.</p>
          ) : (
            initialLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center"
              >
                <div>
                  <span className="font-semibold text-[var(--text-primary)]">
                    [{log.status}]
                  </span>{" "}
                  <span className="text-[var(--text-secondary)]">
                    {log.source} — {sanitizeLogMessage(log.message)}
                  </span>
                </div>
                <div className="tabular-nums text-[var(--text-muted)]">
                  {log.reposProcessed} repos · {log.eventsProcessed} events ·{" "}
                  {formatRelativeTime(log.finishedAt ?? log.startedAt)}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
