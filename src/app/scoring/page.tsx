import { CheckCircle2, Layers, ShieldAlert, Sparkles } from "lucide-react";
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
        <div className="surface-elevated mt-3 space-y-2 overflow-x-auto px-5 py-4 font-mono text-sm font-semibold">
          <div className="text-[var(--accent-primary)]">
            Event Score = Base Points × Quality Multiplier (
            {weights.qualityRules.minMultiplier}x –{" "}
            {weights.qualityRules.maxMultiplier}x) × Repo Tier Weight ×
            Anti-Gaming Factor
          </div>
          <div className="text-[var(--accent-secondary)]">
            Contributor Score = (Σ Event Scores) × Multi-Repo Depth Multiplier (
            1.00x –{" "}
            {Math.max(...weights.multiRepo.tiers.map((t) => t.multiplier)).toFixed(2)}
            x)
          </div>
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
                pts: `${weights.basePoints.PR_MERGED} + log₂(LOC) up to +${weights.basePoints.PR_MERGED_LOC_BONUS_CAP} + body context (+${weights.basePoints.PR_BODY_DETAILED_BONUS}/+${weights.basePoints.PR_BODY_COMPREHENSIVE_BONUS})`,
              },
              {
                name: "Pull Request Opened",
                pts: `${weights.basePoints.PR_OPENED} + body context (+1/+2) (superseded upon merge)`,
              },
              {
                name: "Code Review (5–25 pts)",
                pts: `${weights.basePoints.CODE_REVIEW_SHALLOW} (follow-up / minimal) · ${weights.basePoints.CODE_REVIEW_SUBSTANTIVE} · ${weights.basePoints.CODE_REVIEW_DETAILED} · ${weights.basePoints.CODE_REVIEW_DEEP} · ${weights.basePoints.CODE_REVIEW_COMPREHENSIVE} pts (self-review: 0)`,
              },
              {
                name: "Standalone Default-Branch Commit",
                pts: `${weights.basePoints.COMMIT_TRIVIAL} (<${weights.antiGaming.lowValueCommitMaxLines} LOC) · ${weights.basePoints.COMMIT} (10–39) · ${weights.basePoints.COMMIT + weights.basePoints.COMMIT_SUBSTANTIVE_BONUS} (40–149) · ${weights.basePoints.COMMIT + weights.basePoints.COMMIT_MAJOR_BONUS} (150+) (+${weights.basePoints.COMMIT_BODY_BONUS} w/ body)`,
              },
              {
                name: "Issue Opened (5–15 pts)",
                pts: `${weights.basePoints.ISSUE_OPENED_MINIMAL} (<60 chars) · ${weights.basePoints.ISSUE_OPENED_DETAILED} (60–249) · ${weights.basePoints.ISSUE_OPENED_COMPREHENSIVE} (≥250 chars)`,
              },
              {
                name: "Maintainer Issue Triage & Comments (5–15 pts)",
                pts: `${weights.basePoints.ISSUE_TRIAGED}–${weights.basePoints.ISSUE_TRIAGED_COMPREHENSIVE} pts (points-only — never lowers quality)`,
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
            Context length drives Base Points only. Quality Multiplier measures
            engineering hygiene symmetrically across all 4 factors within{" "}
            {weights.qualityRules.minMultiplier.toFixed(2)}x–
            {weights.qualityRules.maxMultiplier.toFixed(2)}x:
          </p>
          <ul className="mt-4 space-y-2 text-xs text-[var(--text-primary)]">
            {[
              `+${weights.qualityRules.prCiPassed.toFixed(2)} / ${weights.qualityRules.prCiFailed.toFixed(2)} — PR CI checks passed / failed`,
              `+${weights.qualityRules.prHasTests.toFixed(2)} — PR includes unit/integration test files`,
              `+${weights.qualityRules.prLinkedIssue.toFixed(2)} — PR links tracked issue (Closes #123, Dev panel, or no-issue label)`,
              `+${weights.qualityRules.prFocusedScopeBonus.toFixed(2)} — Focused PR scope (1–800 meaningful LOC); ${weights.qualityRules.prOversizedPenalty.toFixed(2)} if >1,500 LOC`,
              `${weights.qualityRules.prNoMeaningfulLinesPenalty.toFixed(2)} — Noise-only PR (lockfiles/assets only)`,
              `+${weights.qualityRules.reviewInlineCommentsBonus.toFixed(2)} — Review with ≥2 inline code comments`,
              `+${weights.qualityRules.reviewLedToChangesBonus.toFixed(2)} — Review requested changes`,
              `+${weights.qualityRules.reviewConstructiveBonus.toFixed(2)} — Constructive review or completed follow-up approval loop (monotonic floor per PR)`,
              `+${weights.qualityRules.commitConventionalBonus.toFixed(2)} — Conventional Commit prefix (feat:, fix:, refactor:)`,
              `+${weights.qualityRules.commitHasTestsBonus.toFixed(2)} — Commit includes unit/integration test changes`,
              `+${weights.qualityRules.commitCleanScopeBonus.toFixed(2)} — Atomic commit scope (1–500 LOC) or links issue (small surgical fixes are not penalized)`,
              `${weights.qualityRules.commitSpamBurstPenalty.toFixed(2)} — Commit spam burst (> ${weights.antiGaming.dailyLowValueCommitLimit} low-diff commits/day)`,
              `+${weights.qualityRules.issueStructuredBonus.toFixed(2)} / +${weights.qualityRules.issueLabeledBonus.toFixed(2)} / +${weights.qualityRules.issueActionableTitleBonus.toFixed(2)} — Structured Markdown / labeled / actionable issue title`,
              `${weights.qualityRules.issueMinimalPenalty.toFixed(2)} / ${weights.qualityRules.issueVagueTitlePenalty.toFixed(2)} — Empty issue (<20 chars) / vague unlabeled title (<10 chars)`,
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
      {/* Section 5: Depth-Gated Multi-Repo Contribution Multiplier */}
      <div className="surface-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers
              className="h-4 w-4 text-[var(--accent-secondary)]"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              5. Depth-Gated Multi-Repo Contribution Multiplier (Breadth + Depth)
            </h2>
          </div>
          <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-secondary)] ring-1 ring-indigo-500/30">
            {weights.multiRepo.enabled ? "Active" : "Disabled"}
          </span>
        </div>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Contributors who deliver meaningful depth across multiple SLIIT SESC
          repositories earn a progressive multiplier over single-repo work, while
          drive-by 1-line touches are blocked by a per-repo depth gate and a
          concentration guard.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-3 text-xs text-[var(--text-secondary)]">
            <div className="surface-elevated p-3.5">
              <div className="font-semibold text-[var(--text-primary)]">
                Qualifying Repo Depth Gate (any 1 required per repo)
              </div>
              <ul className="mt-2 space-y-1">
                <li>
                  • ≥{" "}
                  <strong className="text-[var(--text-primary)]">
                    {weights.multiRepo.minScorePerRepo} raw points
                  </strong>{" "}
                  in that repository, OR
                </li>
                <li>
                  • ≥{" "}
                  <strong className="text-[var(--text-primary)]">
                    {weights.multiRepo.minMergedPrsPerRepo} merged PRs
                  </strong>{" "}
                  in that repository, OR
                </li>
                <li>
                  • ≥{" "}
                  <strong className="text-[var(--text-primary)]">
                    {weights.multiRepo.minSubstantiveReviewsPerRepo} substantive
                    code reviews
                  </strong>{" "}
                  (shallow LGTMs &amp; self-reviews excluded)
                </li>
              </ul>
            </div>

            <div className="surface-elevated p-3.5">
              <div className="font-semibold text-[var(--text-primary)]">
                Tier-Weighted Repo Credits &amp; Spread Guard
              </div>
              <p className="mt-1.5">
                Each qualified repo awards{" "}
                <strong className="text-[var(--text-primary)]">
                  {weights.multiRepo.tierCredits.PRODUCTION} credits
                </strong>{" "}
                (Production),{" "}
                <strong className="text-[var(--text-primary)]">
                  {weights.multiRepo.tierCredits.COMMUNITY} credit
                </strong>{" "}
                (Community), or{" "}
                <strong className="text-[var(--text-primary)]">
                  {weights.multiRepo.tierCredits.ACADEMIC} credits
                </strong>{" "}
                (Academic). If a single repository exceeds{" "}
                <strong className="text-[var(--text-primary)]">
                  {Math.round(
                    weights.multiRepo.maxSingleRepoShareForHighBonus * 100
                  )}
                  %
                </strong>{" "}
                of total raw score, the bonus is capped at{" "}
                <strong className="text-[var(--text-primary)]">
                  {weights.multiRepo.balancedSpreadCapMultiplier.toFixed(2)}x
                </strong>{" "}
                to ensure genuine cross-org impact.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <span>Qualified Repo Credits Tier</span>
              <span>Multiplier</span>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 text-xs">
              <span className="text-[var(--text-secondary)]">
                &lt; {weights.multiRepo.tiers[0]?.minCredits ?? 3} credits
                (Single / Focused)
              </span>
              <span className="font-mono font-semibold text-[var(--text-secondary)]">
                1.00x
              </span>
            </div>
            {weights.multiRepo.tiers.map((tier) => (
              <div
                key={tier.label}
                className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 text-xs"
              >
                <span className="font-medium text-[var(--text-primary)]">
                  ≥ {tier.minCredits} credits — {tier.label}
                </span>
                <span className="font-mono font-bold text-[var(--accent-secondary)]">
                  {tier.multiplier.toFixed(2)}x (+
                  {Math.round((tier.multiplier - 1) * 100)}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
