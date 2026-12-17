import { CheckCircle2, ShieldAlert, Sparkles } from "lucide-react";
import { getActiveScoringWeights } from "@/lib/scoring/recalculate";

export const dynamic = "force-dynamic";

export default async function ScoringFormulaPage() {
  const weights = await getActiveScoringWeights();

  return (
    <div className="space-y-8">
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-[var(--accent-emerald)] ring-1 ring-emerald-500/30">
          100% Auditable Layer 1 Deterministic Engine
        </span>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          SLIIT SESC Scoring &amp; Quality Formula
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-[var(--text-secondary)]">
          Every point on the leaderboard is calculated transparently from
          objective engineering signals—rewarding shipped PRs, thoughtful code
          reviews, structured issue management, and clean commits while blocking
          gaming.
        </p>
      </div>

      {/* Master Formula */}
      <div className="surface-card p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Master Score Formula
        </h2>
        <div className="surface-elevated mt-3 overflow-x-auto px-5 py-4 font-mono text-sm font-semibold text-[var(--accent-primary)]">
          Event Score = Base Points × Quality Multiplier (
          {weights.qualityRules.minMultiplier}x –{" "}
          {weights.qualityRules.maxMultiplier}x) × Repo Tier Weight ×
          Anti-Gaming Factor
        </div>
      </div>

      {/* Base Points + Repo Tiers */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="surface-card p-6">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            1. Base Points by Activity
          </h2>
          <div className="mt-4 space-y-3 text-sm">
            {[
              {
                name: "Pull Request Merged",
                pts: `${weights.basePoints.PR_MERGED} + up to ${weights.basePoints.PR_MERGED_LOC_BONUS_CAP} pts (log₂ scaled by meaningful LOC)`,
              },
              {
                name: "Pull Request Opened",
                pts: `${weights.basePoints.PR_OPENED} pts (superseded upon merge — never double-counted)`,
              },
              {
                name: "Substantive Code Review",
                pts: `${weights.basePoints.CODE_REVIEW_SUBSTANTIVE} pts (shallow LGTM: ${weights.basePoints.CODE_REVIEW_SHALLOW} pts; self-review: 0 pts)`,
              },
              {
                name: "Standalone Default-Branch Commit",
                pts: `${weights.basePoints.COMMIT_TRIVIAL} pts (<${weights.antiGaming.lowValueCommitMaxLines} LOC) · ${weights.basePoints.COMMIT} pts (10–39) · ${weights.basePoints.COMMIT + weights.basePoints.COMMIT_SUBSTANTIVE_BONUS} pts (40–149) · ${weights.basePoints.COMMIT + weights.basePoints.COMMIT_MAJOR_BONUS} pts (150+)`,
              },
              {
                name: "Detailed Issue Opened (≥60 chars)",
                pts: `${weights.basePoints.ISSUE_OPENED_DETAILED} pts (minimal: ${weights.basePoints.ISSUE_OPENED_MINIMAL} pts)`,
              },
              {
                name: "Issue Triaged / Closed",
                pts: `${weights.basePoints.ISSUE_TRIAGED} pts`,
              },
            ].map((row) => (
              <div
                key={row.name}
                className="flex flex-col justify-between gap-1 border-b border-[var(--border-subtle)] pb-2.5 sm:flex-row sm:items-center"
              >
                <span className="font-medium text-[var(--text-primary)]">
                  {row.name}
                </span>
                <span className="font-mono text-xs text-[var(--accent-primary)]">
                  {row.pts}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="surface-card p-6">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            2. Repository Tier Weights
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Production community software carries higher weight than academic
            notes or starter templates.
          </p>
          <div className="mt-4 space-y-3 text-sm">
            {[
              {
                tier: "Production Flagship Apps",
                weight: `${weights.repoTiers.PRODUCTION}x`,
                examples: "events-portal, rheumaconnect-fe, rheumaconnect-be, qr-attendance-scanner",
              },
              {
                tier: "Community Tools & Web",
                weight: `${weights.repoTiers.COMMUNITY}x`,
                examples: "links, sesc-blog, agm, sliit-xtreme-hackathon",
              },
              {
                tier: "Academic & Resource Repos",
                weight: `${weights.repoTiers.ACADEMIC}x`,
                examples: "Year3-Sem2, Year2-Sem2, design-patterns-collection",
              },
              {
                tier: "Excluded / Workshop Starters",
                weight: `${weights.repoTiers.EXCLUDED}x`,
                examples: "git-session-git-101-github-starter-course, archived repos",
              },
            ].map((row) => (
              <div
                key={row.tier}
                className="border-b border-[var(--border-subtle)] pb-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[var(--text-primary)]">
                    {row.tier}
                  </span>
                  <span className="font-mono text-xs font-bold text-[var(--accent-secondary)]">
                    {row.weight}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {row.examples}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Deterministic Quality Heuristics + Anti-Gaming */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="surface-card p-6">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent-emerald)]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              3. Work Quality Multiplier Rules
            </h2>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Starts at 1.00x and adjusts deterministically within{" "}
            {weights.qualityRules.minMultiplier}x–
            {weights.qualityRules.maxMultiplier}x:
          </p>
          <ul className="mt-4 space-y-2 text-xs text-[var(--text-primary)]">
            {[
              `+${weights.qualityRules.prCiPassed.toFixed(2)} — PR CI checks passed (or ${weights.qualityRules.prCiFailed.toFixed(2)} if failed)`,
              `+${weights.qualityRules.prHasTests.toFixed(2)} — PR includes unit/integration test files`,
              `+${weights.qualityRules.prLinkedIssue.toFixed(2)} — PR links to a tracked issue (Closes #123 or GitHub Development panel)`,
              `+${weights.qualityRules.prClearDescription.toFixed(2)} — Clear PR summary (≥80 characters)`,
              `${weights.qualityRules.prOversizedPenalty.toFixed(2)} — Oversized PR (>1,500 meaningful lines)`,
              `${weights.qualityRules.prNoMeaningfulLinesPenalty.toFixed(2)} — Noise-only PR (lockfiles/assets only)`,
              `+${weights.qualityRules.reviewInlineCommentsBonus.toFixed(2)} — Review with ≥2 inline code comments`,
              `+${weights.qualityRules.reviewLedToChangesBonus.toFixed(2)} — Review requested changes that improved code`,
              `+${weights.qualityRules.commitConventionalBonus.toFixed(2)} — Conventional Commit prefix (feat:, fix:, refactor:)`,
              `+${weights.qualityRules.commitSubstantiveValueBonus.toFixed(2)} — Substantive / Major commit (≥40 meaningful lines, ≤1,500)`,
              `+${weights.qualityRules.commitHasTestsBonus.toFixed(2)} — Commit includes unit/integration test changes`,
              `${weights.qualityRules.commitLowValuePenalty.toFixed(2)} — Low-value micro commit (<${weights.antiGaming.lowValueCommitMaxLines} meaningful lines)`,
              `${weights.qualityRules.commitSpamBurstPenalty.toFixed(2)} — Commit spam burst (> ${weights.antiGaming.dailyLowValueCommitLimit} low-diff commits/day)`,
              `+${weights.qualityRules.issueStructuredBonus.toFixed(2)} — Structured issue report with markdown checklist/headings`,
            ].map((rule) => (
              <li key={rule} className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-emerald)]"
                  aria-hidden="true"
                />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="surface-card p-6">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[var(--accent-amber)]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              4. Anti-Gaming &amp; Privacy Guarantees
            </h2>
          </div>
          <ul className="mt-4 space-y-3 text-xs text-[var(--text-secondary)]">
            <li>
              <strong className="text-[var(--text-primary)]">
                Noise File Stripping:
              </strong>{" "}
              <code className="rounded bg-[var(--bg-elevated)] px-1">
                package-lock.json
              </code>
              , <code className="rounded bg-[var(--bg-elevated)] px-1">dist/</code>
              , images, and minified bundles never inflate PR size scores.
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">
                No Double Counting:
              </strong>{" "}
              Commits squashed/merged into a PR are deduplicated against default
              branch commit logs; merge commits and bot accounts (Dependabot,
              Renovate, GitHub Actions) are excluded.
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">
                Daily Diminishing Returns &amp; Micro-Commit Spam Shield:
              </strong>{" "}
              After {weights.antiGaming.dailyCommitFullCreditLimit} commits or{" "}
              {weights.antiGaming.dailyIssueCommentFullCreditLimit} issue actions
              in a single UTC day, additional events decay by{" "}
              {weights.antiGaming.diminishingStepFactor}x per step (floor{" "}
              {weights.antiGaming.minAntiGamingFactor}x). Low-diff micro commits
              (&lt;{weights.antiGaming.lowValueCommitMaxLines} meaningful lines)
              face a stricter cap of{" "}
              {weights.antiGaming.dailyLowValueCommitLimit}/day before decaying by{" "}
              {weights.antiGaming.lowValueCommitDecayFactor}x per step (floor{" "}
              {weights.antiGaming.minLowValueCommitFactor}x) plus a{" "}
              {weights.qualityRules.commitSpamBurstPenalty.toFixed(2)} quality
              penalty.
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">
                Private Repo Transparency + Privacy:
              </strong>{" "}
              Private SESC repo work counts fully toward member scores and org
              totals, while repo names, titles, and links stay masked for
              unauthenticated visitors.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
