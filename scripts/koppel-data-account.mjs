#!/usr/bin/env node
/**
 * Eenmalig: koppel het F&L-Google-account waarmee het dashboard GA4 en Search Console leest.
 *
 *   npm run koppel-data-account
 *
 * Opent Google in de browser; log in met het fnl.nl-account dat bij alle titels kan en geef
 * toestemming. Het script zet daarna GOOGLE_DATA_REFRESH_TOKEN in .env.local, zonder het token te
 * tonen. Zet dezelfde waarde daarna in Vercel (zie README).
 *
 * Gebruikt de OAuth-client uit .env.local en de redirect-URI die lokaal al voor de login
 * geregistreerd is (http://localhost:3000/api/auth/google/callback). Stop dus eerst `npm run dev`.
 */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";

const ENV_FILE = path.join(process.cwd(), ".env.local");
const PORT = 3000;
const REDIRECT_URI = `http://localhost:${PORT}/api/auth/google/callback`;
const SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/analytics.readonly",
  "https://www.googleapis.com/auth/webmasters.readonly",
];
const ENV_NAME = "GOOGLE_DATA_REFRESH_TOKEN";

function readEnv() {
  const env = {};
  for (const line of readFileSync(ENV_FILE, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return env;
}

function writeRefreshToken(token) {
  const lines = readFileSync(ENV_FILE, "utf8").split("\n").filter((l) => !l.startsWith(`${ENV_NAME}=`));
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  lines.push("", `# Data-account voor GA4 + Search Console (npm run koppel-data-account)`, `${ENV_NAME}=${token}`, "");
  writeFileSync(ENV_FILE, lines.join("\n").replace(/\n{3,}/g, "\n\n"));
}

const env = readEnv();
const clientId = env.GOOGLE_CLIENT_ID;
const clientSecret = env.GOOGLE_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  console.error("GOOGLE_CLIENT_ID of GOOGLE_CLIENT_SECRET ontbreekt in .env.local");
  process.exit(1);
}

const state = randomUUID();
const authUrl =
  "https://accounts.google.com/o/oauth2/v2/auth?" +
  new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "select_account consent",
    state,
  });

function page(res, status, text) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><meta charset="utf-8"><body style="font:16px system-ui;padding:2rem">${text}</body>`);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", REDIRECT_URI);
  if (url.pathname !== "/api/auth/google/callback") return page(res, 404, "Niet gevonden");

  const finish = (code) => setTimeout(() => server.close(() => process.exit(code)), 200);
  if (url.searchParams.get("state") !== state) {
    page(res, 400, "Ongeldige state. Start het script opnieuw.");
    return finish(1);
  }
  const code = url.searchParams.get("code");
  if (!code) {
    page(res, 400, `Geen toestemming gekregen (${url.searchParams.get("error") ?? "onbekend"}).`);
    console.error("Geen toestemming gekregen:", url.searchParams.get("error"));
    return finish(1);
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: REDIRECT_URI,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) {
    page(res, 500, "Token ophalen mislukt; zie de terminal.");
    console.error("Token ophalen mislukt:", tokenRes.status, (await tokenRes.text()).slice(0, 300));
    return finish(1);
  }
  const tokens = await tokenRes.json();
  const claims = tokens.id_token
    ? JSON.parse(Buffer.from(tokens.id_token.split(".")[1], "base64url").toString("utf8"))
    : {};
  const granted = String(tokens.scope ?? "").split(" ");
  const missing = SCOPES.slice(2).filter((s) => !granted.includes(s));
  if (!tokens.refresh_token || missing.length) {
    const why = !tokens.refresh_token ? "geen refresh token" : `ontbrekende rechten: ${missing.join(", ")}`;
    page(res, 400, `Niet gelukt (${why}). Start opnieuw en vink alle rechten aan.`);
    console.error(`Niet gelukt: ${why}`);
    return finish(1);
  }

  writeRefreshToken(tokens.refresh_token);
  page(res, 200, `Gekoppeld: <b>${claims.email ?? "onbekend account"}</b>. Je kunt dit venster sluiten.`);
  console.log(`Gekoppeld met ${claims.email ?? "onbekend account"}; ${ENV_NAME} staat in .env.local.`);
  finish(0);
});

server.on("error", (err) => {
  console.error(
    err.code === "EADDRINUSE" ? `Poort ${PORT} is bezet. Stop eerst \`npm run dev\`.` : String(err)
  );
  process.exit(1);
});

server.listen(PORT, () => {
  console.log("Log in met het fnl.nl-account dat bij alle titels kan en geef toestemming.");
  console.log("Opent de browser niet vanzelf? Ga dan naar:\n" + authUrl);
  execFile("open", [authUrl], () => {});
});
