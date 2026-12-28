"use client";

import { useState } from "react";
import type { RepoTier } from "@prisma/client";
import {
  Calculator,
  Download,
  RefreshCw,
  Save,
  Search,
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
  lastSyncedAt: string | null;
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
  const [syncWindow, setSyncWindow] = useState<"30" | "90" | "365" | "all" | "custom">("90");
  const [fromDate, setFromDate] = useState<string>(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [selectedRepos, setSelectedRepos] = useState<string[]>([]);
  const [repoFilter, setRepoFilter] = useState("");
  const [syncingRepo, setSyncingRepo] = useState<string | null>(null);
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
          multiRepo: weights.multiRepo,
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

  function buildSyncPeriodPayload() {
    if (syncWindow === "custom") {
      return {
        payload: { fromDate, toDate },
        label: `${fromDate} → ${toDate}`,
      };
    }
    if (syncWindow === "all") {
      return {
        payload: { lookbackDays: "all" as const },
        label: "all-time",
      };
    }
    const label =
      syncWindow === "30"
        ? "30 days"
        : syncWindow === "365"
          ? "1 year"
          : "90 days";
    return {
      payload: { lookbackDays: Number(syncWindow) },
      label,
    };
  }

  async function runSync(targetRepoNames?: string[]) {
    if (syncWindow === "custom" && (!fromDate || !toDate || fromDate > toDate)) {
      setStatusMsg("Please choose a valid From and To date range.");
      return;
    }

    const { payload, label } = buildSyncPeriodPayload();
    const isTargeted = Boolean(targetRepoNames && targetRepoNames.length > 0);
    const scopeLabel = isTargeted
      ? targetRepoNames!.length === 1
        ? targetRepoNames![0]
        : `${targetRepoNames!.length} selected repos`
      : "all sliitsesc repositories";

    setBusy(true);
    if (targetRepoNames?.length === 1) {
      setSyncingRepo(targetRepoNames[0]);
    }
    setStatusMsg(`Syncing ${scopeLabel} (${label}) from GitHub...`);

    try {
      const res = await fetch("/api/admin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          ...(isTargeted ? { repoNames: targetRepoNames } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "GitHub sync failed");

      const syncedAt: string = json.syncedAt ?? new Date().toISOString();
      if (isTargeted) {
        const syncedSet = new Set(targetRepoNames);
        setRepos((prev) =>
          prev.map((r) => (syncedSet.has(r.name) ? { ...r, lastSyncedAt: syncedAt } : r))
        );
      } else {
        setRepos((prev) => prev.map((r) => ({ ...r, lastSyncedAt: syncedAt })));
      }

      setStatusMsg(
        `Synced ${scopeLabel} (${label}) — ${json.eventsProcessed} new/updated events across ${json.reposProcessed} ${json.reposProcessed === 1 ? "repo" : "repos"}.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setBusy(false);
      setSyncingRepo(null);
    }
  }

  function toggleRepoSelection(repoName: string) {
    setSelectedRepos((prev) =>
      prev.includes(repoName)
        ? prev.filter((name) => name !== repoName)
        : [...prev, repoName]
    );
  }

  const filteredRepos = repos.filter((r) =>
    r.name.toLowerCase().includes(repoFilter.trim().toLowerCase())
  );

  const allFilteredSelected =
    filteredRepos.length > 0 &&
    filteredRepos.every((r) => selectedRepos.includes(r.name));

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredRepos.map((r) => r.name));
      setSelectedRepos((prev) => prev.filter((name) => !filteredSet.has(name)));
    } else {
      const next = new Set(selectedRepos);
      for (const r of filteredRepos) {
        if (!r.isArchived) next.add(r.name);
      }
      setSelectedRepos(Array.from(next));
    }
  }

  return (
    <div className="space-y-6">
      {/* Action Bar */}
      <div className="surface-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Sync lookback window"
              value={syncWindow}
              disabled={busy}
              onChange={(e) =>
                setSyncWindow(
                  e.target.value as "30" | "90" | "365" | "all" | "custom"
                )
              }
              className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)]"
            >
              <option value="30">Last 30 Days</option>
              <option value="90">Last 90 Days</option>
              <option value="365">Last 1 Year</option>
              <option value="all">All-Time</option>
              <option value="custom">Custom Period</option>
            </select>

            {syncWindow === "custom" && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <input
                  type="date"
                  aria-label="Sync from date"
                  value={fromDate}
                  disabled={busy}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)]"
                />
                <span className="text-[var(--text-secondary)]">to</span>
                <input
                  type="date"
                  aria-label="Sync to date"
                  value={toDate}
                  disabled={busy}
                  onChange={(e) => setToDate(e.target.value)}
                  className="h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--text-primary)]"
                />
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => runSync()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Sync All Org Repos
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
        </div>

        <p className="text-[11px] text-[var(--text-secondary)]">
          The selected period above applies to both <strong>Sync All Org Repos</strong> and individual or multi-selected repository syncs below.
        </p>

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

        {/* Multi-Repo Depth & Breadth Multiplier Settings */}
        <div className="mt-6 border-t border-[var(--border-subtle)] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Depth-Gated Multi-Repo Multiplier (Breadth + Depth)
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Applied automatically at aggregation time (no historical event recalculation required).
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={weights.multiRepo.enabled}
                onChange={(e) =>
                  setWeights((prev) => ({
                    ...prev,
                    multiRepo: {
                      ...prev.multiRepo,
                      enabled: e.target.checked,
                    },
                  }))
                }
                className="h-4 w-4 rounded border-[var(--border-strong)]"
              />
              Enable Multi-Repo Bonus
            </label>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                Min Raw Score / Repo
              </span>
              <input
                type="number"
                min={0}
                value={weights.multiRepo.minScorePerRepo}
                onChange={(e) =>
                  setWeights((prev) => ({
                    ...prev,
                    multiRepo: {
                      ...prev.multiRepo,
                      minScorePerRepo: Number(e.target.value) || 0,
                    },
                  }))
                }
                className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--text-primary)]"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                Min Merged PRs / Repo
              </span>
              <input
                type="number"
                min={0}
                value={weights.multiRepo.minMergedPrsPerRepo}
                onChange={(e) =>
                  setWeights((prev) => ({
                    ...prev,
                    multiRepo: {
                      ...prev.multiRepo,
                      minMergedPrsPerRepo: Math.max(0, Math.round(Number(e.target.value) || 0)),
                    },
                  }))
                }
                className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--text-primary)]"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                Min Substantive Reviews / Repo
              </span>
              <input
                type="number"
                min={0}
                value={weights.multiRepo.minSubstantiveReviewsPerRepo}
                onChange={(e) =>
                  setWeights((prev) => ({
                    ...prev,
                    multiRepo: {
                      ...prev.multiRepo,
                      minSubstantiveReviewsPerRepo: Math.max(
                        0,
                        Math.round(Number(e.target.value) || 0)
                      ),
                    },
                  }))
                }
                className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--text-primary)]"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                Max Top Repo Share (0.1–1.0)
              </span>
              <input
                type="number"
                step="0.05"
                min={0.1}
                max={1}
                value={weights.multiRepo.maxSingleRepoShareForHighBonus}
                onChange={(e) =>
                  setWeights((prev) => ({
                    ...prev,
                    multiRepo: {
                      ...prev.multiRepo,
                      maxSingleRepoShareForHighBonus: Math.min(
                        1,
                        Math.max(0.1, Number(e.target.value) || 0.85)
                      ),
                    },
                  }))
                }
                className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--text-primary)]"
              />
            </label>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {weights.multiRepo.tiers.map((tier, idx) => (
              <label key={tier.label} className="block space-y-1 text-xs">
                <span className="font-medium text-[var(--text-secondary)]">
                  {tier.label} (≥{tier.minCredits} cr) Multiplier
                </span>
                <input
                  type="number"
                  step="0.05"
                  min={1}
                  max={3}
                  value={tier.multiplier}
                  onChange={(e) => {
                    const nextVal = Math.max(1, Number(e.target.value) || 1);
                    setWeights((prev) => ({
                      ...prev,
                      multiRepo: {
                        ...prev.multiRepo,
                        tiers: prev.multiRepo.tiers.map((t, i) =>
                          i === idx ? { ...t, multiplier: nextVal } : t
                        ),
                      },
                    }));
                  }}
                  className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--text-primary)]"
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Repo Tier Governance & Targeted Repo Sync */}
      <div className="surface-card p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Repository Tier Weights &amp; Repo-by-Repo Sync
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Assign tiers or sync individual / selected repositories for the chosen time period without re-syncing the whole org.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={repoFilter}
                onChange={(e) => setRepoFilter(e.target.value)}
                placeholder="Filter repos..."
                aria-label="Filter repositories by name"
                className="h-8 w-44 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>

            {selectedRepos.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => runSync(selectedRepos)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Sync Selected ({selectedRepos.length})
              </button>
            )}
          </div>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-label="Repository tier and sync configuration table"
          className="table-wrapper mt-4"
        >
          <table className="data-table">
            <thead>
              <tr>
                <th className="w-8">
                  <input
                    type="checkbox"
                    aria-label="Select all visible repositories"
                    checked={allFilteredSelected}
                    disabled={busy || filteredRepos.length === 0}
                    onChange={toggleSelectAllFiltered}
                    className="h-3.5 w-3.5 rounded border-[var(--border-subtle)]"
                  />
                </th>
                <th>Repository</th>
                <th>Visibility</th>
                <th>Current Tier</th>
                <th>Change Tier</th>
                <th>Last Synced</th>
                <th>Sync Repo</th>
              </tr>
            </thead>
            <tbody>
              {filteredRepos.map((repo) => (
                <tr key={repo.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${repo.name}`}
                      checked={selectedRepos.includes(repo.name)}
                      disabled={busy || repo.isArchived}
                      onChange={() => toggleRepoSelection(repo.name)}
                      className="h-3.5 w-3.5 rounded border-[var(--border-subtle)]"
                    />
                  </td>
                  <td className="font-semibold text-[var(--text-primary)]">
                    {repo.name}
                    {repo.isArchived && (
                      <span className="ml-1.5 text-[10px] font-normal text-[var(--text-muted)]">
                        (archived)
                      </span>
                    )}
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
                  <td className="text-xs tabular-nums text-[var(--text-secondary)]">
                    {repo.lastSyncedAt
                      ? formatRelativeTime(repo.lastSyncedAt)
                      : "Never"}
                  </td>
                  <td>
                    <button
                      type="button"
                      disabled={busy || repo.isArchived}
                      onClick={() => runSync([repo.name])}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--accent-primary)] hover:border-[var(--accent-primary)] disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${syncingRepo === repo.name ? "animate-spin" : ""}`}
                        aria-hidden="true"
                      />
                      {syncingRepo === repo.name ? "Syncing..." : "Sync"}
                    </button>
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
