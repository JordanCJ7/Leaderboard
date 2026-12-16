import { NextRequest, NextResponse } from "next/server";
import { RepoTier } from "@prisma/client";
import { z } from "zod";
import { getSessionFromRequest } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getActiveScoringWeights } from "@/lib/scoring/recalculate";

const UpdateRepoSchema = z.object({
  id: z.string().min(1),
  tier: z.nativeEnum(RepoTier),
});

export async function PATCH(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session?.isOrgOwner) {
    return NextResponse.json({ error: "Owner access required" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = UpdateRepoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const weights = await getActiveScoringWeights();
  const tierWeight = weights.repoTiers[parsed.data.tier];

  const updated = await prisma.repository.update({
    where: { id: parsed.data.id },
    data: {
      tier: parsed.data.tier,
      tierWeight,
    },
  });

  return NextResponse.json({ repository: updated });
}
