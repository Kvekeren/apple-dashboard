import type { AgendaFeedArticle } from "@/lib/agenda-feed";
import { ICREATE_API, ICREATE_TYPES } from "@/lib/icreate-wp";

/**
 * De artikellijst (CMS-feed) van iCreate, opgehaald in de browser. Cloudflare blokkeert de
 * dashboardserver op Vercel, maar laat de browser van de lezer door, en de WordPress REST-API
 * staat CORS toe. Zelfde verzoeken en uitkomst als `fetchTitleFeed("icreate", …)` op de server.
 * Geen eigen headers meesturen: die zouden een CORS-preflight geven die WordPress weigert.
 */

type WpRow = { id?: number; date?: string; link?: string; title?: { rendered?: string } };

function decodeTitle(html: string | undefined): string {
  const el = document.createElement("textarea");
  el.innerHTML = String(html ?? "").replace(/<\/?[^>]+>/g, "");
  return el.value.trim();
}

async function fetchPage(url: string): Promise<{ rows: WpRow[]; totalPages: number } | null> {
  const res = await fetch(url, { credentials: "omit" }).catch(() => null);
  if (!res?.ok) return null;
  const data = (await res.json().catch(() => null)) as unknown;
  if (!Array.isArray(data)) return null;
  return { rows: data as WpRow[], totalPages: Number(res.headers.get("x-wp-totalpages") || "1") || 1 };
}

async function fetchType(rest: string, typeLabel: string, after: string, maxPages: number) {
  const qs = new URLSearchParams({
    per_page: "100",
    after,
    orderby: "date",
    order: "desc",
    _fields: "id,date,link,title",
  });
  const firstUrl = `${ICREATE_API}/${rest}?${qs}`;
  const first = await fetchPage(firstUrl);
  if (!first) return null;
  const rows = [...first.rows];
  const pages = Math.min(first.totalPages, maxPages);
  for (let page = 2; page <= pages; page += 5) {
    const group = Array.from({ length: Math.min(5, pages - page + 1) }, (_, i) => page + i);
    const results = await Promise.all(group.map((p) => fetchPage(`${firstUrl}&page=${p}`)));
    for (const r of results) if (r) rows.push(...r.rows);
  }

  const out: AgendaFeedArticle[] = [];
  for (const rec of rows) {
    if (!rec?.link || !rec.date) continue;
    out.push({
      id: `icreate-wp-${rec.id ?? rec.link}`,
      titleId: "icreate",
      titleLabel: "iCreate",
      headline: decodeTitle(rec.title?.rendered),
      type: typeLabel,
      // WordPress geeft sitetijd (Amsterdam) zonder offset.
      date: rec.date.slice(0, 10),
      time: rec.date.slice(11, 16) || "00:00",
      url: rec.link,
      status: "published",
    });
  }
  return out;
}

/**
 * Gepubliceerde iCreate-artikelen sinds `after` (`YYYY-MM-DDTHH:mm:ss`, sitetijd).
 * `null` als geen enkel posttype op te halen was (bv. geen netwerk of ook in de browser
 * geblokkeerd), zodat de pagina dan de gewone melding laat staan.
 */
export async function fetchIcreateFeedInBrowser(
  after: string,
  maxPages: number
): Promise<AgendaFeedArticle[] | null> {
  const perType = await Promise.all(
    ICREATE_TYPES.map((t) => fetchType(t.rest, t.type, after, maxPages).catch(() => null))
  );
  if (perType.every((r) => r === null)) return null;

  const seen = new Set<string>();
  const unique = perType
    .flat()
    .filter((a): a is AgendaFeedArticle => Boolean(a?.headline))
    .filter((a) => {
      const key = a.url.replace(/\/$/, "");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  unique.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  return unique;
}
