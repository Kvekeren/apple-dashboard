import { NextRequest, NextResponse } from "next/server";

import { OAUTH_STATE_COOKIE, safeNextPath } from "@/lib/session";

/**
 * Alleen wie je bent (voor de domeincheck). De GA4- en Search Console-data komt van het
 * serviceaccount (google-access-token.ts): zo vraagt de login geen gevoelige rechten, en blokkeren
 * Workspace-beheerders van andere organisaties (zoals bigspark.com) het inloggen niet.
 */
const SCOPES = ["openid", "email", "profile"];
const REDIRECT_URI = "/api/auth/google/callback";

export async function GET(request: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const baseUrl = process.env.NEXTAUTH_URL ?? "http://localhost:3000";

  if (!clientId) {
    return NextResponse.redirect(`${baseUrl}/login?error=config`);
  }

  const next = safeNextPath(request.nextUrl.searchParams.get("next"));
  const state = crypto.randomUUID();

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${baseUrl}${REDIRECT_URI}`,
    response_type: "code",
    scope: SCOPES.join(" "),
    prompt: "select_account",
    state,
  });

  const res = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  res.cookies.set(OAUTH_STATE_COOKIE, JSON.stringify({ state, next }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 10 * 60,
    path: "/",
  });
  return res;
}
