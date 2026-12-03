import { NextRequest, NextResponse } from "next/server";

import {
  createSessionToken,
  isAllowedEmail,
  OAUTH_STATE_COOKIE,
  safeNextPath,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/session";

const REDIRECT_URI = "/api/auth/google/callback";

type IdTokenClaims = {
  iss?: string;
  aud?: string;
  exp?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
};

/**
 * Het id_token komt rechtstreeks van Google's token-endpoint over HTTPS; volgens Google hoeft de
 * handtekening dan niet apart gecontroleerd te worden. Uitgever, ontvanger en vervaltijd wel.
 */
function decodeIdToken(idToken: string): IdTokenClaims | null {
  const part = idToken.split(".")[1];
  if (!part) return null;
  try {
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as IdTokenClaims;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const baseUrl = process.env.NEXTAUTH_URL ?? "http://localhost:3000";

  const fail = (error: string, extra?: Record<string, string>) => {
    const params = new URLSearchParams({ error, ...extra });
    const res = NextResponse.redirect(`${baseUrl}/login?${params}`);
    res.cookies.delete(OAUTH_STATE_COOKIE);
    return res;
  };

  const googleError = searchParams.get("error");
  if (googleError) return fail(googleError === "access_denied" ? "access_denied" : "unknown");

  const code = searchParams.get("code");
  if (!code) return fail("no_code");

  let saved: { state?: string; next?: string } = {};
  try {
    saved = JSON.parse(request.cookies.get(OAUTH_STATE_COOKIE)?.value ?? "{}");
  } catch {
    /* ongeldige cookie → state klopt hieronder niet */
  }
  if (!saved.state || saved.state !== searchParams.get("state")) return fail("state");

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret || !process.env.SESSION_SECRET) return fail("config");

  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${baseUrl}${REDIRECT_URI}`,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenResponse.ok) {
      console.error("Token exchange failed:", await tokenResponse.text());
      return fail("token_failed");
    }

    const tokens = (await tokenResponse.json()) as {
      id_token?: string;
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    const claims = tokens.id_token ? decodeIdToken(tokens.id_token) : null;
    const validIssuer =
      claims?.iss === "https://accounts.google.com" || claims?.iss === "accounts.google.com";
    if (
      !claims ||
      !validIssuer ||
      claims.aud !== clientId ||
      !claims.exp ||
      claims.exp * 1000 < Date.now() ||
      !claims.email
    ) {
      return fail("token_failed");
    }

    if (!claims.email_verified || !isAllowedEmail(claims.email)) {
      return fail("domain", { email: claims.email });
    }

    const session = await createSessionToken({ email: claims.email, name: claims.name ?? "" });
    if (!session) return fail("config");

    const res = NextResponse.redirect(`${baseUrl}${safeNextPath(saved.next)}`);
    res.cookies.set(SESSION_COOKIE, session, sessionCookieOptions());
    res.cookies.delete(OAUTH_STATE_COOKIE);

    // Het eigen Google-token van de gebruiker, voor GA4 en Search Console (zie google-access-token.ts).
    if (tokens.access_token) {
      const secure = process.env.NODE_ENV === "production";
      const base = { httpOnly: true, secure, sameSite: "lax" as const, path: "/" };
      res.cookies.set("gsc_access_token", tokens.access_token, { ...base, maxAge: 60 * 60 });
      res.cookies.set(
        "gsc_token_expiry",
        String(Date.now() + (tokens.expires_in ?? 3600) * 1000),
        { ...base, maxAge: 60 * 60 }
      );
      if (tokens.refresh_token) {
        res.cookies.set("gsc_refresh_token", tokens.refresh_token, {
          ...base,
          maxAge: 60 * 60 * 24 * 180,
        });
      }
    }
    return res;
  } catch (err) {
    console.error("Auth callback error:", err);
    return fail("unknown");
  }
}
