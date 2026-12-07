import { NextRequest, NextResponse } from "next/server";

import type { AgendaFeedArticle } from "@/lib/agenda-feed";
import { cachedWithRevalidate, NotConnectedError, TTL } from "@/lib/api-cache";
import { buildArtikelenPayload, type ArtikelenPayload } from "@/lib/artikelen";
import { ICREATE_TYPES, isIcreateHost } from "@/lib/icreate-wp";
import { getGoogleAccessToken } from "@/lib/google-access-token";
import { listTitleIdsInOrder, type SiteTitleId } from "@/lib/site-titles";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ALLOWED_DAYS = [7, 28, 90, 365] as const;

function parseBrand(raw: unknown): SiteTitleId | null {
  const s = typeof raw === "string" ? raw.trim() : "";
  return (listTitleIdsInOrder() as string[]).includes(s) ? (s as SiteTitleId) : null;
}

function parseDays(raw: unknown): number {
  const n = parseInt(String(raw ?? "28"), 10);
  return (ALLOWED_DAYS as readonly number[]).includes(n) ? n : 28;
}

function ttlForDays(days: number): number {
  // Lijsten veranderen langzaam; verlopen data wordt direct getoond en op de achtergrond ververst.
  return days <= 7 ? TTL.HOURS_1 : days <= 28 ? TTL.HOURS_3 : days <= 90 ? TTL.HOURS_6 : TTL.HOURS_12;
}

function errorResponse(err: unknown) {
  if (err instanceof NotConnectedError) {
    return NextResponse.json({ error: "Niet verbonden met Google." }, { status: 401 });
  }
  console.error("artikelen", err);
  return NextResponse.json({ error: "Artikelen laden mislukt." }, { status: 500 });
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const brand = parseBrand(sp.get("brand"));
  if (!brand) return NextResponse.json({ error: "Onbekend merk" }, { status: 400 });

  const days = parseDays(sp.get("days"));
  const forceRefresh = sp.get("refresh") === "1";
  const cacheKey = `artikelen-v1-${brand}-${days}d`;

  try {
    const { data, cache } = await cachedWithRevalidate(
      cacheKey,
      ttlForDays(days),
      () => getGoogleAccessToken(),
      (accessToken) => buildArtikelenPayload(accessToken, brand, days),
      { force: forceRefresh }
    );
    return NextResponse.json(data, { headers: { "X-Cache": cache } });
  } catch (err) {
    return errorResponse(err);
  }
}

/* ------------------------------------------------------------------ */
/* POST: CMS-feed die de browser ophaalde (iCreate, achter Cloudflare)   */
/* ------------------------------------------------------------------ */

const MAX_FEED_ITEMS = 5000;
const ICREATE_TYPE_LABELS = new Set<string>(ICREATE_TYPES.map((t) => t.type));

/** Alleen iCreate-artikelen met een geldige vorm; de rest valt weg. */
function parseBrowserFeed(raw: unknown): AgendaFeedArticle[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_FEED_ITEMS) return null;
  const out: AgendaFeedArticle[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const a = item as Record<string, unknown>;
    const { url, headline, type, date, time } = a;
    if (typeof url !== "string" || typeof headline !== "string" || typeof type !== "string") continue;
    if (typeof date !== "string" || typeof time !== "string") continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) continue;
    if (!ICREATE_TYPE_LABELS.has(type) || !headline.trim() || headline.length > 500) continue;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    if (parsed.protocol !== "https:" || !isIcreateHost(parsed.hostname)) continue;
    out.push({
      id: `icreate-wp-${parsed.pathname}`,
      titleId: "icreate",
      titleLabel: "iCreate",
      headline: headline.trim(),
      type,
      date,
      time,
      url: parsed.href,
      status: "published",
    });
  }
  return out;
}

/** Korte vingerafdruk van de feed: verandert zodra er een artikel bijkomt of wijzigt. */
function feedHash(feed: AgendaFeedArticle[]): string {
  let h = 0x811c9dc5;
  for (const a of feed) {
    const s = `${a.url}|${a.date}|${a.time}|${a.headline}\n`;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  }
  return `${(h >>> 0).toString(36)}-${feed.length}`;
}

type BrowserFeedCacheEntry = { hash: string; payload: ArtikelenPayload };

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const brand = parseBrand(body?.brand);
  // Alleen voor iCreate: dat is de enige titel die de server niet zelf kan lezen.
  if (brand !== "icreate") return NextResponse.json({ error: "Onbekend merk" }, { status: 400 });
  const days = parseDays(body?.days);
  const feed = parseBrowserFeed(body?.feed);
  if (!feed?.length) return NextResponse.json({ error: "Lege of ongeldige feed" }, { status: 400 });

  const hash = feedHash(feed);
  try {
    const { data, cache } = await cachedWithRevalidate<BrowserFeedCacheEntry>(
      // Vaste sleutel per titel en periode; de hash bepaalt of de opgeslagen lijst nog klopt.
      `artikelen-v1-${brand}-${days}d-browserfeed`,
      ttlForDays(days),
      () => getGoogleAccessToken(),
      async (accessToken) => ({
        hash,
        payload: await buildArtikelenPayload(accessToken, brand, days, feed),
      }),
      { isUsable: (d) => d?.hash === hash }
    );
    return NextResponse.json(data.payload, { headers: { "X-Cache": cache } });
  } catch (err) {
    return errorResponse(err);
  }
}
