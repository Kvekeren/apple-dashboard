import { NextRequest, NextResponse } from "next/server";

import { getCached, setCached, TTL } from "@/lib/api-cache";
import {
  getCurrentIsoWeekRange,
  getSameIsoWeekLastYearForWeek,
} from "@/lib/iso-week-range";
import { getGoogleAccessToken } from "@/lib/google-access-token";
import { fetchDiscoverData } from "@/lib/search-console";

const TOP_LIMIT = 30;

type ReferenceWeek = { isoWeek: number; referenceDate: Date };

/**
 * `week` is een ISO-weeknummer (1–53, dit jaar) of, zoals DiscoverSnoop het nu geeft, JJJJWW
 * (bijv. 202649). Bij JJJJWW telt dat jaar als referentie, zodat "vorig jaar" klopt.
 */
function resolveReferenceIsoWeek(weekParam: string | null): ReferenceWeek | null {
  if (weekParam == null || weekParam === "") {
    return { isoWeek: getCurrentIsoWeekRange().isoWeek, referenceDate: new Date() };
  }
  const parsed = Number.parseInt(weekParam, 10);
  if (!Number.isFinite(parsed)) return null;
  if (parsed >= 1 && parsed <= 53) return { isoWeek: parsed, referenceDate: new Date() };
  const year = Math.floor(parsed / 100);
  const isoWeek = parsed % 100;
  if (year < 2000 || year > 2100 || isoWeek < 1 || isoWeek > 53) return null;
  // Midden in het jaar valt het ISO-jaar altijd samen met het kalenderjaar.
  return { isoWeek, referenceDate: new Date(Date.UTC(year, 5, 15)) };
}

async function loadPayload(accessToken: string, ref: ReferenceWeek) {
  const range = getSameIsoWeekLastYearForWeek(ref.isoWeek, ref.referenceDate);
  const rows = await fetchDiscoverData(accessToken, range.startDate, range.endDate);

  const discoverByUrl = Object.fromEntries(
    rows
      .filter((r) => r.impressions > 0)
      .sort((a, b) => b.clicks - a.clicks)
      .slice(0, TOP_LIMIT * 3)
      .map((r) => [r.url, { clicks: r.clicks, impressions: r.impressions }])
  );

  const current = getCurrentIsoWeekRange();
  return {
    meta: {
      ...range,
      currentIsoWeek: ref.isoWeek,
      currentIsoWeekYear: current.isoWeekYear,
    },
    discoverByUrl,
  };
}

export async function GET(request: NextRequest) {
  const forceRefresh = request.nextUrl.searchParams.get("refresh") === "1";
  const ref = resolveReferenceIsoWeek(
    request.nextUrl.searchParams.get("week")
  );

  if (ref == null) {
    return NextResponse.json({ error: "Ongeldige week" }, { status: 400 });
  }

  const range = getSameIsoWeekLastYearForWeek(ref.isoWeek, ref.referenceDate);
  const cacheKey = `discover-yoy-week-ref${ref.isoWeek}-w${range.isoWeek}-${range.isoWeekYear}`;

  if (!forceRefresh) {
    const cached = await getCached<Awaited<ReturnType<typeof loadPayload>>>(cacheKey, TTL.HOURS_2);
    if (cached) return NextResponse.json(cached);
  }

  const accessToken = await getGoogleAccessToken();

  if (!accessToken) {
    return NextResponse.json(
      { error: "Niet verbonden met Search Console" },
      { status: 401 }
    );
  }

  try {
    const payload = await loadPayload(accessToken, ref);
    await setCached(cacheKey, payload);
    return NextResponse.json(payload);
  } catch (err) {
    console.error("Discover YoY week fetch error:", err);
    return NextResponse.json(
      { error: "Discover vorig jaar ophalen mislukt" },
      { status: 500 }
    );
  }
}
