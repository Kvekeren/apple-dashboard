import { readFileSync } from "node:fs";

import { google } from "googleapis";

/**
 * Waarmee het dashboard GA4 en Search Console leest. Gebruikers loggen alleen in om te laten zien
 * wie ze zijn (openid/email/profile); ze geven geen toegang tot hun eigen Google-data. Zo blokkeren
 * Workspace-beheerders van andere organisaties (zoals bigspark.com) het inloggen niet.
 *
 * 1. Data-account (heeft voorrang): GOOGLE_DATA_REFRESH_TOKEN, een refresh token van één
 *    F&L-account dat bij alle titels kan, eenmalig gemaakt met `npm run koppel-data-account`.
 *    Gebruikt dezelfde OAuth-client (GOOGLE_CLIENT_ID/SECRET) als de login.
 * 2. Serviceaccount: apple-dashboard@seo-news-monitor.iam.gserviceaccount.com, met
 *    GOOGLE_SERVICE_ACCOUNT_KEY (JSON, letterlijk of base64) of lokaal GOOGLE_SERVICE_ACCOUNT_KEY_FILE.
 *    Werkt pas als het als Kijker in GA4 en als gebruiker in Search Console is toegevoegd.
 */
const SCOPES = [
  "https://www.googleapis.com/auth/analytics.readonly",
  "https://www.googleapis.com/auth/webmasters.readonly",
];

type DataClient = { getAccessToken(): Promise<{ token?: string | null }> };

function dataAccountClient(): DataClient | null {
  const refreshToken = process.env.GOOGLE_DATA_REFRESH_TOKEN?.trim();
  if (!refreshToken) return null;
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_DATA_REFRESH_TOKEN staat er, maar GOOGLE_CLIENT_ID of GOOGLE_CLIENT_SECRET ontbreekt");
  }
  const oauth = new google.auth.OAuth2(clientId, clientSecret);
  oauth.setCredentials({ refresh_token: refreshToken });
  return oauth;
}

function serviceAccountClient(): DataClient | null {
  let raw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.trim();
  if (!raw) {
    const file = process.env.GOOGLE_SERVICE_ACCOUNT_KEY_FILE?.trim();
    if (!file) return null;
    raw = readFileSync(file, "utf8").trim();
  }
  const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const key = JSON.parse(json) as { client_email?: string; private_key?: string };
  if (!key.client_email || !key.private_key) {
    throw new Error("Serviceaccount-sleutel mist client_email of private_key");
  }
  return new google.auth.JWT({ email: key.client_email, key: key.private_key, scopes: SCOPES });
}

let client: DataClient | null | undefined;

function getClient(): DataClient | null {
  if (client !== undefined) return client;
  try {
    client = dataAccountClient() ?? serviceAccountClient();
    if (!client) {
      console.error("Geen Google-data-account ingesteld (GOOGLE_DATA_REFRESH_TOKEN of GOOGLE_SERVICE_ACCOUNT_KEY)");
    }
  } catch (err) {
    console.error("Google-data-account ongeldig ingesteld:", err);
    client = null;
  }
  return client;
}

/** Access token voor GA4/Search Console (de library ververst en cachet het zelf), of null. */
export async function getGoogleAccessToken(): Promise<string | null> {
  const c = getClient();
  if (!c) return null;
  try {
    const { token } = await c.getAccessToken();
    return token ?? null;
  } catch (err) {
    console.error("Google-token ophalen mislukt:", err);
    return null;
  }
}
