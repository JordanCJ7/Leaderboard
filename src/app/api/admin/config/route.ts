import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { mergeScoringWeights } from "@/lib/scoring/config";
import { getActiveScoringWeights } from "@/lib/scoring/recalculate";

const ScoringConfigSchema = z.object({
  basePoints: z
    .object({
      PR_MERGED: z.number().min(0).max(200),
      PR_MERGED_LOC_LOG_SCALE: z.number().min(0).max(20),
      PR_MERGED_LOC_BONUS_CAP: z.number().min(0).max(100),
      PR_BODY_DETAILED_BONUS: z.number().min(0).max(20),
      PR_BODY_COMPREHENSIVE_BONUS: z.number().min(0).max(30),
      PR_OPENED: z.number().min(0).max(50),
      CODE_REVIEW_SUBSTANTIVE: z.number().min(0).max(100),
      CODE_REVIEW_DETAILED: z.number().min(0).max(100),
      CODE_REVIEW_DEEP: z.number().min(0).max(100),
      CODE_REVIEW_COMPREHENSIVE: z.number().min(0).max(100),
      CODE_REVIEW_SHALLOW: z.number().min(0).max(20),
      COMMIT: z.number().min(0).max(50),
      COMMIT_TRIVIAL: z.number().min(0).max(20),
      COMMIT_SUBSTANTIVE_BONUS: z.number().min(0).max(30),
      COMMIT_MAJOR_BONUS: z.number().min(0).max(50),
      COMMIT_BODY_BONUS: z.number().min(0).max(20),
      ISSUE_OPENED_DETAILED: z.number().min(0).max(50),
      ISSUE_OPENED_COMPREHENSIVE: z.number().min(0).max(50),
      ISSUE_OPENED_MINIMAL: z.number().min(0).max(20),
      ISSUE_TRIAGED: z.number().min(0).max(50),
      ISSUE_TRIAGED_DETAILED: z.number().min(0).max(50),
      ISSUE_TRIAGED_COMPREHENSIVE: z.number().min(0).max(50),
      ISSUE_COMMENT: z.number().min(0).max(50),
    })
    .partial(),
  repoTiers: z
    .object({
      PRODUCTION: z.number().min(0).max(5),
      COMMUNITY: z.number().min(0).max(5),
      ACADEMIC: z.number().min(0).max(5),
      EXCLUDED: z.number().min(0).max(5),
    })
    .partial()
    .optional(),
  multiRepo: z
    .object({
      enabled: z.boolean(),
      minScorePerRepo: z.number().min(0).max(500),
      minMergedPrsPerRepo: z.number().int().min(0).max(50),
      minSubstantiveReviewsPerRepo: z.number().int().min(0).max(50),
      tierCredits: z
        .object({
          PRODUCTION: z.number().min(0).max(5),
          COMMUNITY: z.number().min(0).max(5),
          ACADEMIC: z.number().min(0).max(5),
          EXCLUDED: z.number().min(0).max(5),
        })
        .partial(),
      maxSingleRepoShareForHighBonus: z.number().min(0.1).max(1),
      balancedSpreadCapMultiplier: z.number().min(1).max(2),
      tiers: z
        .array(
          z.object({
            minCredits: z.number().min(1).max(50),
            multiplier: z.number().min(1).max(3),
            label: z.string().min(1).max(60),
          })
        )
        .min(1)
        .max(10),
    })
    .partial()
    .optional(),
});

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session?.isOrgOwner) {
    return NextResponse.json({ error: "Owner access required" }, { status: 403 });
  }

  const weights = await getActiveScoringWeights();
  return NextResponse.json({ weights });
}

export async function PATCH(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session?.isOrgOwner) {
    return NextResponse.json({ error: "Owner access required" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = ScoringConfigSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid scoring config", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const current = await getActiveScoringWeights();
  const nextWeights = mergeScoringWeights({
    ...current,
    basePoints: { ...current.basePoints, ...parsed.data.basePoints },
    repoTiers: { ...current.repoTiers, ...parsed.data.repoTiers },
    multiRepo: parsed.data.multiRepo
      ? {
          ...current.multiRepo,
          ...parsed.data.multiRepo,
          tierCredits: {
            ...current.multiRepo.tierCredits,
            ...parsed.data.multiRepo.tierCredits,
          },
          tiers: parsed.data.multiRepo.tiers ?? current.multiRepo.tiers,
        }
      : current.multiRepo,
  });

  await prisma.scoringConfig.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      weights: JSON.parse(JSON.stringify(nextWeights)),
      updatedBy: session.login,
    },
    update: {
      weights: JSON.parse(JSON.stringify(nextWeights)),
      updatedBy: session.login,
    },
  });

  return NextResponse.json({ weights: nextWeights });
}
