import type { NextRequest } from "next/server";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

export const SESSION_COOKIE_NAME = "sesc_session";

export interface UserSession {
  login: string;
  name: string | null;
  avatarUrl: string | null;
  isOrgMember: boolean;
  isOrgOwner: boolean;
}

function getSecretKey(): Uint8Array {
  const secret =
    process.env.SESSION_SECRET?.trim() ||
    "dev-only-insecure-session-secret-change-in-production";
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(payload: UserSession): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<UserSession | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (typeof payload.login !== "string") return null;
    return {
      login: payload.login,
      name: typeof payload.name === "string" ? payload.name : null,
      avatarUrl: typeof payload.avatarUrl === "string" ? payload.avatarUrl : null,
      isOrgMember: Boolean(payload.isOrgMember),
      isOrgOwner: Boolean(payload.isOrgOwner),
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<UserSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function getSessionFromRequest(
  req: NextRequest
): Promise<UserSession | null> {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}
