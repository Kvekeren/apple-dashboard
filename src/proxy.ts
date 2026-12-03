import { NextRequest, NextResponse } from "next/server";

import { readSessionToken, SESSION_COOKIE } from "@/lib/session";

/**
 * Toegangspoort voor het hele dashboard: zonder geldige sessie (ingelogd met een toegestaan
 * mailadres, zie session.ts) krijgen pagina's een doorverwijzing naar /login en API's een 401.
 */
export async function proxy(request: NextRequest) {
  const user = await readSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (user) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  }

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  if (pathname !== "/") loginUrl.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // Alles behalve de login zelf, Next-bestanden en de huisstijl-assets die /login nodig heeft.
  matcher: ["/((?!login|api/auth/google|api/auth/logout|_next/|favicon\\.ico|brand/|fnl/).*)"],
};
