import { NextResponse } from "next/server";

import { SESSION_COOKIE } from "@/lib/session";

export async function GET() {
  const baseUrl = process.env.NEXTAUTH_URL ?? "http://localhost:3000";
  const res = NextResponse.redirect(`${baseUrl}/login?loggedOut=1`);
  for (const name of [SESSION_COOKIE, "gsc_access_token", "gsc_refresh_token", "gsc_token_expiry"]) {
    res.cookies.delete(name);
  }
  return res;
}
