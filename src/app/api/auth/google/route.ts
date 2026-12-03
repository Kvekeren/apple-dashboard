import { NextRequest, NextResponse } from "next/server";

import { OAUTH_STATE_COOKIE, safeNextPath } from "@/lib/session";

/**
 * Wie ben je (openid/email, voor de domeincheck) én leesrechten op je eigen GA4 en Search Console:
 * het dashboard toont de data waar jouw Google-account zelf bij kan.
 */
const SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/analytics.readonly",
];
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
    // offline + consent: Google geeft dan een refresh token, zodat de koppeling niet na een uur stopt.
    access_type: "offline",
    prompt: "select_account consent",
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
