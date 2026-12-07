/** Posttypes van iCreate in de WordPress REST-API, met het label dat het dashboard toont. */
export const ICREATE_TYPES = [
  { rest: "nieuws", type: "Nieuws" },
  { rest: "tips", type: "Tips" },
  { rest: "reviews", type: "Review" },
  { rest: "hardware", type: "Hardware" },
  { rest: "koopadvies", type: "Koopadvies" },
  { rest: "software", type: "Software" },
  { rest: "academy", type: "Academy" },
] as const;

export const ICREATE_API = "https://www.icreatemagazine.nl/wp-json/wp/v2";

export function isIcreateHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "icreatemagazine.nl" || h === "www.icreatemagazine.nl";
}
