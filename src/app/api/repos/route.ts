import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { getRepositoriesData } from "@/lib/queries/analytics";

export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  const canViewPrivate = Boolean(session?.isOrgMember);
  const data = await getRepositoriesData(canViewPrivate);
  return NextResponse.json(data);
}
