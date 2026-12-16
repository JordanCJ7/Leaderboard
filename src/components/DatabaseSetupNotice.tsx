import { Database, Terminal } from "lucide-react";

export function DatabaseSetupNotice() {
  return (
    <div className="surface-card p-6 sm:p-8">
      <div className="flex items-start gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-[var(--accent-amber)] ring-1 ring-amber-500/30">
          <Database className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Connect PostgreSQL (Neon or Supabase) to Load Live Data
          </h2>
          <p className="max-w-2xl text-sm text-[var(--text-secondary)]">
            No live database connection is configured yet. Add your Neon or
            Supabase <code className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-xs">DATABASE_URL</code> and{" "}
            <code className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-xs">DIRECT_URL</code> to{" "}
            <code className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-xs">.env</code>, then push the schema and seed sample data:
          </p>
          <div className="surface-elevated flex items-center gap-2 overflow-x-auto px-4 py-3 font-mono text-xs text-[var(--text-primary)]">
            <Terminal className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>npx prisma db push &amp;&amp; npm run db:seed</span>
          </div>
        </div>
      </div>
    </div>
  );
}
