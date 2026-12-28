import { describe, expect, it } from "vitest";
import { DEFAULT_SCORING_WEIGHTS, mergeScoringWeights } from "../config";
import {
  computeMultiRepoBonus,
  isSubstantiveReviewEvent,
  type RepoContributionSnapshot,
} from "../multi-repo";

function makeRepo(
  id: string,
  overrides: Partial<RepoContributionSnapshot> = {}
): RepoContributionSnapshot {
  return {
    repositoryId: id,
    repositoryName: `repo-${id}`,
    isPrivate: false,
    tier: "COMMUNITY",
    rawScore: 50,
    eventsCount: 3,
    prsMerged: 1,
    substantiveReviews: 1,
    ...overrides,
  };
}

describe("Phase A: Depth-Gated Multi-Repo Contribution Multiplier", () => {
  it("blocks drive-by 1-line touches across many repos via the depth gate", () => {
    const driveByRepos = Array.from({ length: 10 }, (_, idx) =>
      makeRepo(`driveby-${idx}`, {
        rawScore: 5,
        prsMerged: 0,
        substantiveReviews: 0,
      })
    );

    const result = computeMultiRepoBonus(driveByRepos, 50);
    expect(result.totalReposTouched).toBe(10);
    expect(result.qualifiedReposCount).toBe(0);
    expect(result.effectiveRepoCredits).toBe(0);
    expect(result.multiplier).toBe(1.0);
    expect(result.bonusPoints).toBe(0);
    expect(result.finalScore).toBe(50);
  });

  it("qualifies repositories via score, merged PRs, or substantive reviews", () => {
    const repos: RepoContributionSnapshot[] = [
      makeRepo("by-score", { rawScore: 40, prsMerged: 0, substantiveReviews: 0 }),
      makeRepo("by-prs", { rawScore: 20, prsMerged: 2, substantiveReviews: 0 }),
      makeRepo("by-reviews", { rawScore: 18, prsMerged: 0, substantiveReviews: 3 }),
      makeRepo("unqualified", { rawScore: 20, prsMerged: 1, substantiveReviews: 2 }),
    ];

    const result = computeMultiRepoBonus(repos, 98);
    expect(result.qualifiedReposCount).toBe(3);
    expect(result.effectiveRepoCredits).toBe(3);
    expect(result.multiplier).toBe(1.05);
    expect(result.finalScore).toBe(102.9);
    expect(result.bonusPoints).toBe(4.9);

    const byScore = result.repos.find((r) => r.repositoryId === "by-score");
    const byPrs = result.repos.find((r) => r.repositoryId === "by-prs");
    const byReviews = result.repos.find((r) => r.repositoryId === "by-reviews");
    const unqualified = result.repos.find((r) => r.repositoryId === "unqualified");

    expect(byScore?.qualificationReasons).toEqual(["SCORE"]);
    expect(byPrs?.qualificationReasons).toEqual(["MERGED_PRS"]);
    expect(byReviews?.qualificationReasons).toEqual(["SUBSTANTIVE_REVIEWS"]);
    expect(unqualified?.qualified).toBe(false);
    expect(unqualified?.tierCredit).toBe(0);
  });

  it("applies tier-weighted repo credits (Production 1.25, Community 1.0, Academic 0.5, Excluded 0)", () => {
    const prodAndCommunity: RepoContributionSnapshot[] = [
      makeRepo("p1", { tier: "PRODUCTION", rawScore: 60 }),
      makeRepo("p2", { tier: "PRODUCTION", rawScore: 60 }),
      makeRepo("p3", { tier: "PRODUCTION", rawScore: 60 }),
      makeRepo("c1", { tier: "COMMUNITY", rawScore: 60 }),
      makeRepo("ex", { tier: "EXCLUDED", rawScore: 100 }),
    ];

    // 3 * 1.25 + 1 * 1.0 = 4.75 credits -> Multi-Repo Core (4-5) = 1.15x
    const res = computeMultiRepoBonus(prodAndCommunity, 240);
    expect(res.totalReposTouched).toBe(4);
    expect(res.qualifiedReposCount).toBe(4);
    expect(res.effectiveRepoCredits).toBe(4.75);
    expect(res.multiplier).toBe(1.15);
    expect(res.finalScore).toBe(276);
    expect(res.nextTier).toEqual({
      label: "Org Pillar (6–7)",
      multiplier: 1.25,
      minCredits: 6,
      creditsNeeded: 1.25,
    });

    // 4 Academic repos = 4 * 0.5 = 2.0 credits (< 3) -> stays at 1.00x
    const academicOnly = Array.from({ length: 4 }, (_, i) =>
      makeRepo(`acad-${i}`, { tier: "ACADEMIC", rawScore: 50 })
    );
    const acadRes = computeMultiRepoBonus(academicOnly, 200);
    expect(acadRes.qualifiedReposCount).toBe(4);
    expect(acadRes.effectiveRepoCredits).toBe(2);
    expect(acadRes.multiplier).toBe(1.0);
  });

  it("rewards 6-7 and 8+ qualified repo credits with 1.25x and 1.35x multipliers", () => {
    const sixRepos = Array.from({ length: 6 }, (_, i) =>
      makeRepo(`c-${i}`, { tier: "COMMUNITY", rawScore: 50 })
    );
    const sixRes = computeMultiRepoBonus(sixRepos, 300);
    expect(sixRes.effectiveRepoCredits).toBe(6);
    expect(sixRes.multiplier).toBe(1.25);
    expect(sixRes.finalScore).toBe(375);

    const eightRepos = Array.from({ length: 8 }, (_, i) =>
      makeRepo(`m-${i}`, { tier: "COMMUNITY", rawScore: 50 })
    );
    const eightRes = computeMultiRepoBonus(eightRepos, 400);
    expect(eightRes.effectiveRepoCredits).toBe(8);
    expect(eightRes.multiplier).toBe(1.35);
    expect(eightRes.finalScore).toBe(540);
    expect(eightRes.nextTier).toBeNull();
  });

  it("enforces the balanced spread concentration guard when 1 repo exceeds 85% of raw score", () => {
    const lopsidedRepos: RepoContributionSnapshot[] = [
      makeRepo("main", { tier: "COMMUNITY", rawScore: 900 }),
      makeRepo("side1", { tier: "COMMUNITY", rawScore: 35 }),
      makeRepo("side2", { tier: "COMMUNITY", rawScore: 35 }),
      makeRepo("side3", { tier: "COMMUNITY", rawScore: 35 }),
    ];

    // 4.0 credits would normally give 1.15x, but top repo share is 900 / 1005 = 89.55% (> 85%)
    const res = computeMultiRepoBonus(lopsidedRepos, 1005);
    expect(res.effectiveRepoCredits).toBe(4);
    expect(res.uncappedMultiplier).toBe(1.15);
    expect(res.concentrationCapped).toBe(true);
    expect(res.multiplier).toBe(1.05);
    expect(res.tierLabel).toContain("Spread-Capped");
    expect(res.finalScore).toBe(1055.3);
  });

  it("supports disabling the multiplier cleanly and deep-merging partial configs", () => {
    const repos = Array.from({ length: 5 }, (_, i) => makeRepo(`r-${i}`));
    const merged = mergeScoringWeights({
      multiRepo: {
        ...DEFAULT_SCORING_WEIGHTS.multiRepo,
        enabled: false,
      },
    });
    const res = computeMultiRepoBonus(repos, 250, merged.multiRepo);
    expect(res.enabled).toBe(false);
    expect(res.multiplier).toBe(1.0);
    expect(res.bonusPoints).toBe(0);
    expect(res.finalScore).toBe(250);
  });

  it("distinguishes substantive reviews from shallow LGTMs and self-reviews", () => {
    expect(
      isSubstantiveReviewEvent({
        type: "CODE_REVIEW",
        antiGamingFactor: 1,
        basePoints: 12,
        reviewCommentsCount: 2,
        reviewBodyLength: 50,
        reviewState: "COMMENTED",
      })
    ).toBe(true);

    expect(
      isSubstantiveReviewEvent({
        type: "CODE_REVIEW",
        antiGamingFactor: 1,
        basePoints: 2,
        reviewCommentsCount: 0,
        reviewBodyLength: 4,
        reviewState: "APPROVED",
      })
    ).toBe(false);

    expect(
      isSubstantiveReviewEvent({
        type: "CODE_REVIEW",
        antiGamingFactor: 0,
        basePoints: 0,
        reviewCommentsCount: 3,
        reviewBodyLength: 100,
        reviewState: "COMMENTED",
      })
    ).toBe(false);
  });
});
