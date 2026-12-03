import Image from "next/image";

import { GoogleLogo } from "@/components/google-logo";
import { allowedEmailDomains, safeNextPath } from "@/lib/session";

export const metadata = { title: "Inloggen — F&L Media Monitoring" };

const ERRORS: Record<string, string> = {
  access_denied: "Inloggen is geannuleerd.",
  no_code: "Google gaf geen inlogcode terug. Probeer het opnieuw.",
  state: "De inlogpoging is verlopen. Probeer het opnieuw.",
  config: "Inloggen is op de server nog niet ingesteld. Neem contact op met de beheerder.",
  token_failed: "Inloggen bij Google is mislukt. Probeer het opnieuw.",
  unknown: "Inloggen is mislukt. Probeer het opnieuw.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const error = one(params.error);
  const email = one(params.email);
  const loggedOut = one(params.loggedOut) === "1";
  const next = safeNextPath(one(params.next));
  const domains = allowedEmailDomains().map((d) => `@${d}`);
  const domainList =
    domains.length > 1 ? `${domains.slice(0, -1).join(", ")} of ${domains.at(-1)}` : domains[0];

  const message =
    error === "domain"
      ? `${email ?? "Dit account"} heeft geen toegang. Log in met een ${domainList}-adres.`
      : error
        ? (ERRORS[error] ?? ERRORS.unknown)
        : null;

  const loginHref = next === "/" ? "/api/auth/google" : `/api/auth/google?next=${encodeURIComponent(next)}`;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--fnl-blue-pale)] px-4 py-12">
      <section className="fnl-card w-full max-w-sm p-6 text-center">
        <Image
          src="/brand/wordmark.png"
          alt="F&L Media"
          width={188}
          height={36}
          className="mx-auto h-8 w-auto"
          priority
        />
        <h1 className="mt-6 text-lg font-semibold text-foreground">Monitoring-dashboard</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Log in met je Google-account van {domainList}.
        </p>

        {message && (
          <p
            role="alert"
            className="mt-4 rounded-[8px] border border-[var(--fnl-warning)]/35 bg-[#fdf8ed] px-3 py-2 text-left text-sm text-[var(--fnl-ink-2)]"
          >
            {message}
          </p>
        )}
        {!message && loggedOut && (
          <p className="mt-4 text-sm text-muted-foreground">Je bent uitgelogd.</p>
        )}

        <a
          href={loginHref}
          className="mt-6 inline-flex h-9 w-full items-center justify-center gap-2 rounded-[4px] bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <GoogleLogo />
          Inloggen met Google
        </a>
      </section>
    </main>
  );
}
