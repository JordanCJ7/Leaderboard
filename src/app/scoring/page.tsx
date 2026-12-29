import { Layers, ShieldAlert, Sparkles } from "lucide-react";
import { getActiveScoringWeights } from "@/lib/scoring/recalculate";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ScoringFormulaPage() {
  const weights = await getActiveScoringWeights();
  const qr = weights.qualityRules;

  const qualityGroups = [
    {
      title: "Pull Requests",
      rules: [
        { delta: `+${qr.prCiPassed.toFixed(2)}`, label: "CI checks passed", positive: true },
        { delta: qr.prCiFailed.toFixed(2), label: "CI checks failed", positive: false },
        { delta: `+${qr.prHasTests.toFixed(2)}`, label: "Includes unit/integration tests", positive: true },
        { delta: `+${qr.prLinkedIssue.toFixed(2)}`, label: "Links tracked issue or no-issue label", positive: true },
        { delta: `+${qr.prFocusedScopeBonus.toFixed(2)}`, label: "Focused scope (1-800 LOC)", positive: true },
        { delta: qr.prOversizedPenalty.toFixed(2), label: "Oversized PR (>1,500 LOC)", positive: false },
        { delta: qr.prNoMeaningfulLinesPenalty.toFixed(2), label: "Noise-only PR (lockfiles/assets only)", positive: false },
      ],
    },
    {
      title: "Code Reviews",
      rules: [
        { delta: `+${qr.reviewInlineCommentsBonus.toFixed(2)}`, label: "2+ inline code comments", positive: true },
        { delta: `+${qr.reviewLedToChangesBonus.toFixed(2)}`, label: "Requested changes", positive: true },
        { delta: `+${qr.reviewConstructiveBonus.toFixed(2)}`, label: "Constructive feedback or follow-up approval", positive: true },
        { delta: qr.reviewShallowPenalty.toFixed(2), label: "Standalone minimal approval (<15 chars)", positive: false },
      ],
    },
    {
      title: "Commits",
      rules: [
        { delta: `+${qr.commitConventionalBonus.toFixed(2)}`, label: "Conventional Commit prefix (feat:, fix:)", positive: true },
        { delta: `+${qr.commitHasTestsBonus.toFixed(2)}`, label: "Includes test changes", positive: true },
        { delta: `+${qr.commitCleanScopeBonus.toFixed(2)}`, label: "Focused scope (1-500 LOC) or linked issue", positive: true },
        { delta: qr.commitOversizedPenalty.toFixed(2), label: "Oversized commit (>1,500 LOC)", positive: false },
        { delta: qr.commitEmptyDiffPenalty.toFixed(2), label: "No meaningful source diff", positive: false },
        { delta: qr.commitSpamBurstPenalty.toFixed(2), label: `Low-diff burst (>${weights.antiGaming.dailyLowValueCommitLimit}/day)`, positive: false },
      ],
    },
    {
      title: "Issues",
      rules: [
        { delta: `+${qr.issueStructuredBonus.toFixed(2)}`, label: "Structured Markdown description", positive: true },
        { delta: `+${qr.issueLabeledBonus.toFixed(2)}`, label: "Categorized with labels", positive: true },
        { delta: `+${qr.issueActionableTitleBonus.toFixed(2)}`, label: "Clear title (15+ chars)", positive: true },
        { delta: qr.issueMinimalPenalty.toFixed(2), label: "Minimal description (<20 chars)", positive: false },
        { delta: qr.issueVagueTitlePenalty.toFixed(2), label: "Vague unlabeled title (<10 chars)", positive: false },
      ],
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          Scoring Formula
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-[var(--text-secondary)]">
          Contribution points are calculated from merged PRs, code reviews,
          commits, and issues, weighted by repository tier and quality rules.
        </p>
      </div>

      {/* Formula */}
      <div className="surface-card p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Formula
        </h2>
        <div className="surface-elevated mt-3 space-y-2 overflow-x-auto px-5 py-4 font-mono text-sm font-semibold">
          <div className="text-[var(--accent-primary)]">
            Event Score = Base Points × Quality Multiplier (
            {qr.minMultiplier.toFixed(2)}x - {qr.maxMultiplier.toFixed(2)}x) ×
            Repo Tier Weight × Anti-Gaming Factor
          </div>
          <div className="text-[var(--accent-secondary)]">
            Contributor Score = (Σ Event Scores) × Multi-Repo Multiplier (1.00x
            -{" "}
            {Math.max(...weights.multiRepo.tiers.map((t) => t.multiplier)).toFixed(2)}
            x)
          </div>
        </div>
      </div>

      {/* Base Points + Repo Tiers */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="surface-card p-6">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            1. Base Points
          </h2>
          <div className="mt-4 space-y-3 text-sm">
            {[
              {
                name: "Pull Request Merged",
                pts: `${weights.basePoints.PR_MERGED} + log₂(LOC) up to +${weights.basePoints.PR_MERGED_LOC_BONUS_CAP} + body context (+${weights.basePoints.PR_BODY_DETAILED_BONUS}/+${weights.basePoints.PR_BODY_COMPREHENSIVE_BONUS})`,
              },
              {
                name: "Pull Request Opened",
                pts: `${weights.basePoints.PR_OPENED} + body context (+1/+2) (replaced on merge)`,
              },
              {
                name: "Code Review (5-25 pts)",
                pts: `${weights.basePoints.CODE_REVIEW_SHALLOW} (minimal/follow-up) · ${weights.basePoints.CODE_REVIEW_SUBSTANTIVE} · ${weights.basePoints.CODE_REVIEW_DETAILED} · ${weights.basePoints.CODE_REVIEW_DEEP} · ${weights.basePoints.CODE_REVIEW_COMPREHENSIVE} pts (self-review: 0)`,
              },
              {
                name: "Default-Branch Commit",
                pts: `${weights.basePoints.COMMIT_TRIVIAL} (<${weights.antiGaming.lowValueCommitMaxLines} LOC) · ${weights.basePoints.COMMIT} (10-39) · ${weights.basePoints.COMMIT + weights.basePoints.COMMIT_SUBSTANTIVE_BONUS} (40-149) · ${weights.basePoints.COMMIT + weights.basePoints.COMMIT_MAJOR_BONUS} (150+) (+${weights.basePoints.COMMIT_BODY_BONUS} w/ body)`,
              },
              {
                name: "Issue Opened (5-15 pts)",
                pts: `${weights.basePoints.ISSUE_OPENED_MINIMAL} (<60 chars) · ${weights.basePoints.ISSUE_OPENED_DETAILED} (60-249) · ${weights.basePoints.ISSUE_OPENED_COMPREHENSIVE} (>=250 chars)`,
              },
              {
                name: "Issue Triage & Comments (5-15 pts)",
                pts: `${weights.basePoints.ISSUE_TRIAGED}-${weights.basePoints.ISSUE_TRIAGED_COMPREHENSIVE} pts (points only, excluded from quality average)`,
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
            Production software carries higher weight than academic notes or
            starter templates.
          </p>
          <div className="mt-4 space-y-3 text-sm">
            {[
              {
                tier: "Production",
                weight: `${weights.repoTiers.PRODUCTION}x`,
                examples:
                  "events-portal, rheumaconnect-fe, rheumaconnect-be, qr-attendance-scanner",
              },
              {
                tier: "Community",
                weight: `${weights.repoTiers.COMMUNITY}x`,
                examples: "links, sesc-blog, agm, sliit-xtreme-hackathon",
              },
              {
                tier: "Academic",
                weight: `${weights.repoTiers.ACADEMIC}x`,
                examples:
                  "Year3-Sem2, Year2-Sem2, design-patterns-collection",
              },
              {
                tier: "Excluded",
                weight: `${weights.repoTiers.EXCLUDED}x`,
                examples:
                  "git-session-git-101-github-starter-course, archived repos",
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

      {/* Quality Multiplier Rules */}
      <div className="surface-card p-6">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent-emerald)]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            3. Quality Multiplier Rules
          </h2>
        </div>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Context length affects Base Points only. Quality Multiplier starts at
          1.00x and is clamped between {qr.minMultiplier.toFixed(2)}x and{" "}
          {qr.maxMultiplier.toFixed(2)}x. Follow-up reviews on the same PR never
          lower your prior review quality for that PR.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
          {qualityGroups.map((group) => (
            <div key={group.title} className="surface-elevated p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {group.title}
              </h3>
              <ul className="mt-3 space-y-2 text-xs">
                {group.rules.map((rule) => (
                  <li
                    key={`${group.title}-${rule.label}`}
                    className="flex items-center gap-2.5"
                  >
                    <span
                      className={cn(
                        "w-12 shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold tabular-nums",
                        rule.positive
                          ? "bg-emerald-500/15 text-[var(--accent-emerald)]"
                          : "bg-rose-500/15 text-[var(--accent-rose)]"
                      )}
                    >
                      {rule.delta}
                    </span>
                    <span className="text-[var(--text-primary)]">
                      {rule.label}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* Anti-Gaming & Privacy */}
      <div className="surface-card p-6">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-[var(--accent-amber)]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            4. Anti-Gaming &amp; Privacy
          </h2>
        </div>
        <ul className="mt-4 grid grid-cols-1 gap-4 text-xs text-[var(--text-secondary)] md:grid-cols-2">
          <li>
            <strong className="text-[var(--text-primary)]">
              Noise File Stripping:
            </strong>{" "}
            <code className="rounded bg-[var(--bg-elevated)] px-1">
              package-lock.json
            </code>
            , <code className="rounded bg-[var(--bg-elevated)] px-1">dist/</code>
            , images, and minified bundles are excluded from LOC scoring.
          </li>
          <li>
            <strong className="text-[var(--text-primary)]">
              No Double Counting:
            </strong>{" "}
            Commits merged in a PR are deduplicated against default-branch logs;
            merge commits and bots (Dependabot, Renovate, GitHub Actions) are
            excluded.
          </li>
          <li>
            <strong className="text-[var(--text-primary)]">
              Daily Diminishing Returns:
            </strong>{" "}
            After {weights.antiGaming.dailyCommitFullCreditLimit} commits or{" "}
            {weights.antiGaming.dailyIssueCommentFullCreditLimit} issue actions
            per UTC day, extra events decay by{" "}
            {weights.antiGaming.diminishingStepFactor}x per step (floor{" "}
            {weights.antiGaming.minAntiGamingFactor}x). Low-diff commits (&lt;
            {weights.antiGaming.lowValueCommitMaxLines} LOC) cap at{" "}
            {weights.antiGaming.dailyLowValueCommitLimit}/day before decaying by{" "}
            {weights.antiGaming.lowValueCommitDecayFactor}x (floor{" "}
            {weights.antiGaming.minLowValueCommitFactor}x).
          </li>
          <li>
            <strong className="text-[var(--text-primary)]">
              Private Repositories:
            </strong>{" "}
            Work in private SESC repos counts toward scores and org totals; repo
            names, titles, and links stay hidden for non-members.
          </li>
        </ul>
      </div>

      {/* Multi-Repo Multiplier */}
      <div className="surface-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers
              className="h-4 w-4 text-[var(--accent-secondary)]"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              5. Multi-Repo Multiplier
            </h2>
          </div>
          <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-secondary)] ring-1 ring-indigo-500/30">
            {weights.multiRepo.enabled ? "Active" : "Disabled"}
          </span>
        </div>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Contributors with sustained work across multiple repositories earn a
          multiplier once each repo clears the depth gate.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-3 text-xs text-[var(--text-secondary)]">
            <div className="surface-elevated p-3.5">
              <div className="font-semibold text-[var(--text-primary)]">
                Depth Gate (any 1 required per repo)
              </div>
              <ul className="mt-2 space-y-1">
                <li>
                  • &gt;={" "}
                  <strong className="text-[var(--text-primary)]">
                    {weights.multiRepo.minScorePerRepo} raw points
                  </strong>
                </li>
                <li>
                  • &gt;={" "}
                  <strong className="text-[var(--text-primary)]">
                    {weights.multiRepo.minMergedPrsPerRepo} merged PRs
                  </strong>
                </li>
                <li>
                  • &gt;={" "}
                  <strong className="text-[var(--text-primary)]">
                    {weights.multiRepo.minSubstantiveReviewsPerRepo} substantive
                    reviews
                  </strong>
                </li>
              </ul>
            </div>

            <div className="surface-elevated p-3.5">
              <div className="font-semibold text-[var(--text-primary)]">
                Repo Credits &amp; Concentration Cap
              </div>
              <p className="mt-1.5">
                Qualified repos award{" "}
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
                (Academic). If one repo holds more than{" "}
                <strong className="text-[var(--text-primary)]">
                  {Math.round(
                    weights.multiRepo.maxSingleRepoShareForHighBonus * 100
                  )}
                  %
                </strong>{" "}
                of raw score, the bonus caps at{" "}
                <strong className="text-[var(--text-primary)]">
                  {weights.multiRepo.balancedSpreadCapMultiplier.toFixed(2)}x
                </strong>
                .
              </p>
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <span>Tier</span>
              <span>Multiplier</span>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 text-xs">
              <span className="text-[var(--text-secondary)]">
                Single / Focused (&lt;{" "}
                {weights.multiRepo.tiers[0]?.minCredits ?? 3} credits)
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
                  {tier.label} (&gt;= {tier.minCredits} credits)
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
