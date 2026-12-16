import { getSession } from "@/lib/auth/session";
import { getRepositoriesData } from "@/lib/queries/analytics";
import { DatabaseSetupNotice } from "@/components/DatabaseSetupNotice";
import { ReposClient } from "@/components/ReposClient";

export const dynamic = "force-dynamic";

export default async function RepositoriesPage() {
  const session = await getSession();
  const canViewPrivate = Boolean(session?.isOrgMember);
  const data = await getRepositoriesData(canViewPrivate);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          SLIIT SESC Repositories
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Per-repository health monitoring, tier weighting, open PR queues, and
          engineering impact across the organization.
        </p>
      </div>

      {!data.dbReady ? (
        <DatabaseSetupNotice />
      ) : (
        <ReposClient
          repositories={data.repositories}
          hiddenPrivateCount={data.hiddenPrivateCount}
        />
      )}
    </div>
  );
}
