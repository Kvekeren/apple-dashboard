/**
 * Inlogsessie voor het dashboard: een ondertekende cookie met e-mail en naam van wie via Google
 * heeft ingelogd. Alleen adressen op een toegestaan domein (ALLOWED_EMAIL_DOMAINS) krijgen er een.
 *
 * Gebruikt alleen Web Crypto, zodat dezelfde code in proxy.ts én in de API-routes draait.
 */

export const SESSION_COOKIE = "fl_session";
export const OAUTH_STATE_COOKIE = "fl_oauth_state";
export const SESSION_MAX_AGE_S = 60 * 60 * 24 * 30; // 30 dagen

const DEFAULT_ALLOWED_DOMAINS = ["fnl.nl", "bigspark.com"];

export type SessionUser = { email: string; name: string };
type SessionPayload = SessionUser & { exp: number };

export function allowedEmailDomains(): string[] {
  const raw = process.env.ALLOWED_EMAIL_DOMAINS;
  const list = raw
    ? raw
        .split(",")
        .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
        .filter(Boolean)
    : DEFAULT_ALLOWED_DOMAINS;
  return list;
}

export function isAllowedEmail(email: string): boolean {
  const domain = email.toLowerCase().split("@")[1];
  return Boolean(domain) && allowedEmailDomains().includes(domain);
}

function sessionSecret(): string | null {
  const s = process.env.SESSION_SECRET;
  return s && s.length >= 32 ? s : null;
}

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

/** Maakt de cookiewaarde `<payload>.<handtekening>`; null als SESSION_SECRET ontbreekt. */
export async function createSessionToken(user: SessionUser): Promise<string | null> {
  const secret = sessionSecret();
  if (!secret) return null;
  const payload: SessionPayload = {
    email: user.email.toLowerCase(),
    name: user.name,
    exp: Date.now() + SESSION_MAX_AGE_S * 1000,
  };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(body));
  return `${body}.${toBase64Url(new Uint8Array(sig))}`;
}

/** Controleert handtekening, vervaldatum én domein (zodat een ingetrokken domein direct telt). */
export async function readSessionToken(token: string | undefined): Promise<SessionUser | null> {
  const secret = sessionSecret();
  if (!secret || !token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(secret),
      fromBase64Url(sig) as BufferSource,
      encoder.encode(body)
    );
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as SessionPayload;
    if (typeof payload.exp !== "number" || Date.now() > payload.exp) return null;
    if (typeof payload.email !== "string" || !isAllowedEmail(payload.email)) return null;
    return { email: payload.email, name: typeof payload.name === "string" ? payload.name : "" };
  } catch {
    return null;
  }
}

export function sessionCookieOptions(maxAge = SESSION_MAX_AGE_S) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    maxAge,
    path: "/",
  };
}

/** Alleen relatieve paden binnen de app toestaan als terugkeeradres na het inloggen. */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (next.startsWith("/api/") || next.startsWith("/login")) return "/";
  return next;
}
