import { ShieldAlert } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { isDatabaseConfigured, prisma } from "@/lib/db";
import { getActiveScoringWeights } from "@/lib/scoring/recalculate";
import { AdminDashboardClient } from "@/components/AdminDashboardClient";
import { DatabaseSetupNotice } from "@/components/DatabaseSetupNotice";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getSession();

  if (!session?.isOrgOwner) {
    return (
      <div className="surface-card mx-auto max-w-xl p-8 text-center">
        <ShieldAlert
          className="mx-auto h-10 w-10 text-[var(--accent-amber)]"
          aria-hidden="true"
        />
        <h1 className="mt-4 text-xl font-bold text-[var(--text-primary)]">
          SESC Organization Owner Access Required
        </h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Sign in with a GitHub account that holds the <strong>Owner</strong>{" "}
          role in <code className="rounded bg-[var(--bg-elevated)] px-1">sliitsesc</code>{" "}
          to configure repository tiers, adjust scoring weights, trigger syncs,
          or export CSV reports.
        </p>
        {!session && (
          <a
            href="/api/auth/login"
            className="mt-5 inline-flex items-center rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500"
          >
            Sign in with GitHub
          </a>
        )}
      </div>
    );
  }

  if (!isDatabaseConfigured()) {
    return <DatabaseSetupNotice />;
  }

  const [repos, weights, logs] = await Promise.all([
    prisma.repository.findMany({
      orderBy: [{ tier: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        isPrivate: true,
        isArchived: true,
        tier: true,
        tierWeight: true,
        lastSyncedAt: true,
      },
    }),
    getActiveScoringWeights(),
    prisma.syncLog.findMany({
      orderBy: { startedAt: "desc" },
      take: 15,
    }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          Admin &amp; Scoring Governance
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Signed in as Owner <strong>@{session.login}</strong>. Manage repo
          tiers, scoring multipliers, manual GitHub syncs, and CSV exports.
        </p>
      </div>

      <AdminDashboardClient
        initialRepos={repos.map((r) => ({
          ...r,
          lastSyncedAt: r.lastSyncedAt?.toISOString() ?? null,
        }))}
        initialWeights={weights}
        initialLogs={logs.map((l) => ({
          ...l,
          startedAt: l.startedAt.toISOString(),
          finishedAt: l.finishedAt?.toISOString() ?? null,
        }))}
      />
    </div>
  );
}
