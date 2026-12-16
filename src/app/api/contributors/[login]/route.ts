import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { getContributorProfile } from "@/lib/queries/analytics";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ login: string }> }
) {
  const { login } = await context.params;
  const session = await getSessionFromRequest(req);
  const canViewPrivate = Boolean(session?.isOrgMember);

  const profile = await getContributorProfile(login, canViewPrivate);
  if (!profile) {
    return NextResponse.json(
      { error: "Contributor not found" },
      { status: 404 }
    );
  }

  return NextResponse.json(profile);
}
