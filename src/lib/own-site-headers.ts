/**
 * Cloudflare op icreatemagazine.nl daagt verzoeken vanaf de datacenter-IP's van Vercel uit
 * (403, `cf-mitigated: challenge`). Dan mislukken HTML, wp-json, news-sitemap én afbeeldingen.
 * Een WAF-regel op die zone laat verzoeken met deze geheime header door. De token staat in de
 * env-var `FNL_ORIGIN_TOKEN`. Hij gaat alleen mee naar sites van F&L zelf, nooit naar andere.
 */
const OWN_HOSTS = ["icreatemagazine.nl"];

export const OWN_SITE_HEADER = "X-FNL-Dashboard";

function isOwnHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return OWN_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/** Extra headers voor een fetch naar `url`: de token bij een eigen site, anders niets. */
export function ownSiteHeaders(url: string): Record<string, string> {
  const token = process.env.FNL_ORIGIN_TOKEN?.trim();
  if (!token || !isOwnHost(url)) return {};
  return { [OWN_SITE_HEADER]: token };
}
