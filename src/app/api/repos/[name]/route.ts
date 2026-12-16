import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/session";
import { getRepositoryDetail } from "@/lib/queries/analytics";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ name: string }> }
) {
  const { name } = await context.params;
  const session = await getSessionFromRequest(req);
  const canViewPrivate = Boolean(session?.isOrgMember);

  const result = await getRepositoryDetail(name, canViewPrivate);
  if (result.status === "not_found" || result.status === "not_configured") {
    return NextResponse.json({ error: "Repository not found" }, { status: 404 });
  }
  if (result.status === "forbidden") {
    return NextResponse.json(
      { error: "Sign in as a SLIIT SESC GitHub member to view private repositories." },
      { status: 403 }
    );
  }

  return NextResponse.json(result);
}
