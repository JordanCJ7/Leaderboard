import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { recalculateAllScores } from "@/lib/scoring/recalculate";

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session?.isOrgOwner) {
    return NextResponse.json({ error: "Owner access required" }, { status: 403 });
  }

  const result = await recalculateAllScores(session.login);
  return NextResponse.json({ ok: true, ...result });
}
