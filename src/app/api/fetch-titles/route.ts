import { NextRequest, NextResponse } from "next/server";
import {
  setCachedDatePublished,
  getCachedDatesPublished,
} from "@/lib/date-published-cache";
import { setCachedTitle, getCachedTitles } from "@/lib/title-cache";
import { setCachedOgImage, getCachedOgImages } from "@/lib/og-image-cache";
import { fetchPageOgMeta } from "@/lib/og-meta";
import { kvGetMany, kvSet } from "@/lib/shared-cache";

const MAX_URLS = 48;
/** Zoveel pagina's tegelijk ophalen; één voor één kostte bij 16 artikelen ~15 s, zo ~1 s. */
const CONCURRENCY = 8;
/**
 * Pagina's waar na een poging nog iets ontbrak (geen og:image of datum, of geblokkeerd door
 * Cloudflare) niet bij elk bezoek opnieuw ophalen, maar pas na deze tijd.
 */
const RETRY_AFTER_SEC = 6 * 60 * 60;

function norm(url: string): string {
  return url.replace(/\/$/, "");
}

function triedKey(url: string): string {
  return `metatried-${norm(url)}`;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const urls = Array.isArray(body.urls) ? body.urls : [];
    if (urls.length === 0) {
      return NextResponse.json({ titles: {}, images: {}, dates: {} });
    }

    const trimmed: string[] = urls
      .filter((u: unknown): u is string => typeof u === "string")
      .map((u: string) => u.trim())
      .filter(Boolean)
      .slice(0, MAX_URLS);

    const titlesOut: Record<string, string> = {};
    const imagesOut: Record<string, string> = {};
    const datesOut: Record<string, string> = {};

    const [cachedTitles, cachedImages, cachedDates, recentlyTried] = await Promise.all([
      getCachedTitles(trimmed),
      getCachedOgImages(trimmed),
      getCachedDatesPublished(trimmed),
      kvGetMany<number>(trimmed.map(triedKey)),
    ]);

    const needFetch: string[] = [];
    for (const url of trimmed) {
      const t = cachedTitles[url];
      const img = cachedImages[url];
      const date = cachedDates[url];
      if (t) titlesOut[url] = t;
      if (img) imagesOut[url] = img;
      if (date) datesOut[url] = date;
      if ((!t || !img || !date) && !recentlyTried.has(triedKey(url))) needFetch.push(url);
    }

    function store(out: Record<string, string>, url: string, value: string) {
      out[url] = value;
      const normalized = norm(url);
      if (normalized !== url) out[normalized] = value;
    }

    async function fetchOne(url: string) {
      const meta = await fetchPageOgMeta(url);
      const writes: Promise<void>[] = [];
      if (meta.title) {
        store(titlesOut, url, meta.title);
        writes.push(setCachedTitle(url, meta.title));
      }
      if (meta.imageUrl) {
        store(imagesOut, url, meta.imageUrl);
        writes.push(setCachedOgImage(url, meta.imageUrl));
      }
      if (meta.dateLabel) {
        store(datesOut, url, meta.dateLabel);
        writes.push(setCachedDatePublished(url, meta.dateLabel));
      }
      if (!meta.title || !meta.imageUrl || !meta.dateLabel) {
        writes.push(kvSet(triedKey(url), Date.now(), RETRY_AFTER_SEC));
      }
      await Promise.all(writes);
    }

    for (let i = 0; i < needFetch.length; i += CONCURRENCY) {
      await Promise.all(needFetch.slice(i, i + CONCURRENCY).map(fetchOne));
    }

    return NextResponse.json({ titles: titlesOut, images: imagesOut, dates: datesOut });
  } catch (err) {
    console.error("Fetch titles error:", err);
    return NextResponse.json({ titles: {}, images: {}, dates: {} }, { status: 500 });
  }
}
