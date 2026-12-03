import { NextResponse } from "next/server";
import { cookies } from "next/headers";

import { getGoogleAccessToken } from "@/lib/google-access-token";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session";

/**
 * `connected`: het eigen Google-token van de gebruiker werkt (GA4/GSC-data beschikbaar).
 * `user`: wie er is ingelogd (proxy.ts laat zonder sessie niemand hier komen).
 */
export async function GET() {
  const cookieStore = await cookies();
  const user = await readSessionToken(cookieStore.get(SESSION_COOKIE)?.value);
  const accessToken = await getGoogleAccessToken(cookieStore);
  return NextResponse.json({ connected: Boolean(accessToken), user });
}
