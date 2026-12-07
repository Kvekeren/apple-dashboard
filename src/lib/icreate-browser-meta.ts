import { formatDiscoverArticleDate } from "@/lib/discover-snoop";
import { ICREATE_API, isIcreateHost } from "@/lib/icreate-wp";

/**
 * Cloudflare op icreatemagazine.nl blokkeert de server (Vercel) met een challenge, maar laat
 * de browser van de lezer door. De WordPress REST-API van iCreate staat CORS toe, dus in de
 * browser halen we daar de uitgelichte afbeelding, titel en datum op als de server niets had.
 * Resultaten blijven 30 dagen in localStorage, zodat niet elke paginaweergave opnieuw vraagt.
 */

const STORAGE_KEY = "icreate-browser-meta-v2";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const CONCURRENCY = 6;

/** Eerste padsegment van de URL → REST-basis van het posttype. */
const PATH_TO_REST: Record<string, string> = {
  nieuws: "nieuws",
  tips: "tips",
  review: "reviews",
  reviews: "reviews",
  producten: "hardware",
  hardware: "hardware",
  achtergrond: "achtergrond",
  academy: "academy",
  software: "software",
  koopadvies: "koopadvies",
};

export type BrowserPageMeta = {
  image?: string;
  title?: string;
  /** Datumlabel, bv. `7 dec 2026`. */
  date?: string;
  /** Publicatiemoment zoals WordPress het geeft: `2026-12-07T13:17:00`, sitetijd zonder offset. */
  iso?: string;
};

type Stored = Record<string, BrowserPageMeta & { at: number }>;

/** Ook URL's zonder schema (zoals in de WWDC-data) tellen mee. */
function absolute(url: string): string {
  const u = url.trim();
  return u.includes("://") ? u : `https://${u}`;
}

export function isIcreateUrl(url: string): boolean {
  try {
    return isIcreateHost(new URL(absolute(url)).hostname);
  } catch {
    return false;
  }
}

function norm(url: string): string {
  return absolute(url).replace(/\/$/, "");
}

function readStore(): Stored {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") as Stored;
  } catch {
    return {};
  }
}

function writeStore(store: Stored) {
  try {
    const now = Date.now();
    for (const [k, v] of Object.entries(store)) if (now - v.at > MAX_AGE_MS) delete store[k];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* localStorage vol of uit: dan alleen voor deze sessie */
  }
}

function decode(html: string): string {
  const el = document.createElement("textarea");
  el.innerHTML = html.replace(/<\/?[^>]+>/g, "");
  return el.value.trim();
}

type WpMedia = {
  source_url?: string;
  media_details?: { sizes?: Record<string, { source_url?: string }> };
};
type WpPost = {
  title?: { rendered?: string };
  date?: string;
  _embedded?: { "wp:featuredmedia"?: WpMedia[] };
};

async function lookup(url: string): Promise<BrowserPageMeta | null> {
  const segments = new URL(url).pathname.split("/").filter(Boolean);
  const slug = segments.at(-1);
  if (!slug) return null;
  const base = PATH_TO_REST[segments[0]] ?? (segments.length === 1 ? "pages" : null);
  if (!base) return null;

  const qs = new URLSearchParams({
    slug,
    _embed: "wp:featuredmedia",
    _fields: "title,date,_links,_embedded",
  });
  const res = await fetch(`${ICREATE_API}/${base}?${qs}`, { credentials: "omit" });
  if (!res.ok) return null;
  const posts = (await res.json()) as WpPost[];
  const post = Array.isArray(posts) ? posts[0] : undefined;
  if (!post) return {};

  const media = post._embedded?.["wp:featuredmedia"]?.[0];
  const sizes = media?.media_details?.sizes;
  const image = sizes?.medium_large?.source_url ?? sizes?.large?.source_url ?? media?.source_url;
  return {
    image: image || undefined,
    title: post.title?.rendered ? decode(post.title.rendered) : undefined,
    date: post.date ? formatDiscoverArticleDate(post.date) || undefined : undefined,
    iso: post.date || undefined,
  };
}

/**
 * Meta voor de iCreate-URL's uit `urls` (andere URL's worden genegeerd), uit localStorage
 * of via de REST-API. Sleutels: de URL zoals meegegeven én zonder slash aan het eind.
 */
export async function fetchIcreateMetaInBrowser(
  urls: readonly string[]
): Promise<Record<string, BrowserPageMeta>> {
  const wanted = [...new Set(urls.filter(isIcreateUrl).map(norm))];
  if (!wanted.length) return {};

  const store = readStore();
  const now = Date.now();
  const found: Record<string, BrowserPageMeta> = {};
  const missing: string[] = [];
  for (const u of wanted) {
    const hit = store[u];
    if (hit && now - hit.at < MAX_AGE_MS) found[u] = hit;
    else missing.push(u);
  }

  for (let i = 0; i < missing.length; i += CONCURRENCY) {
    const batch = missing.slice(i, i + CONCURRENCY);
    const metas = await Promise.all(batch.map((u) => lookup(u).catch(() => null)));
    batch.forEach((u, j) => {
      const meta = metas[j];
      if (!meta) return; // netwerk/blokkade: niet onthouden, later opnieuw
      found[u] = meta;
      store[u] = { ...meta, at: now };
    });
  }
  if (missing.length) writeStore(store);

  const out: Record<string, BrowserPageMeta> = {};
  for (const u of urls) {
    if (!isIcreateUrl(u)) continue;
    const meta = found[norm(u)];
    if (meta) out[u] = out[u.trim().replace(/\/$/, "")] = meta;
  }
  return out;
}
