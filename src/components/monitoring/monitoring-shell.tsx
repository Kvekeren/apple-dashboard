"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleAlert, RefreshCw, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { AccountDialog, type SessionUser } from "@/components/monitoring/google-auth-ui";
import {
  MonitoringRefreshProvider,
  useMonitoringRefresh,
} from "@/components/monitoring/monitoring-refresh-context";
import { MONITORING_NAV } from "@/lib/monitoring/shared";

type MonitoringAuthContextValue = {
  /** Het eigen Google-token van de gebruiker werkt (GA4/GSC-data beschikbaar). */
  gscConnected: boolean;
  gscAuthChecked: boolean;
};

const MonitoringAuthContext = createContext<MonitoringAuthContextValue>({
  gscConnected: false,
  gscAuthChecked: false,
});

export function useMonitoringAuth() {
  return useContext(MonitoringAuthContext);
}

function MonitoringShellInner({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const accountDialogRef = useRef<HTMLDialogElement>(null);
  const { refreshing, refreshAvailable, runRefresh } = useMonitoringRefresh();

  const [gscConnected, setGscConnected] = useState(false);
  const [gscAuthChecked, setGscAuthChecked] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);

  const checkStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/status", { credentials: "include" });
      if (res.status === 401) {
        // Sessie verlopen: opnieuw inloggen en daarna terug naar deze pagina.
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { connected: boolean; user: SessionUser | null };
        setGscConnected(data.connected);
        setUser(data.user);
      }
    } catch {
      setGscConnected(false);
    } finally {
      setGscAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  return (
    <MonitoringAuthContext.Provider value={{ gscConnected, gscAuthChecked }}>
    <div className="min-h-screen bg-background">
      <header className="fnl-monitoring-nav sticky top-0 z-50 bg-[var(--fnl-blue-pale)]">
        <div className="mx-auto flex h-12 max-w-[var(--container-max)] items-center gap-4 px-4 sm:px-6">
          <Link href="/" className="shrink-0">
            <Image
              src="/brand/wordmark.png"
              alt="F&L Media"
              width={188}
              height={36}
              className="h-7 w-auto"
              priority
            />
          </Link>

          <nav className="fnl-monitoring-tabs" aria-label="Monitoring">
            {MONITORING_NAV.map(({ href, label, requiresAuth }) => {
              const disabled = requiresAuth && !gscConnected;
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
              return disabled ? (
                <span
                  key={href}
                  className="fnl-monitoring-tab shrink-0 cursor-not-allowed opacity-40"
                  aria-disabled
                >
                  {label}
                </span>
              ) : (
                <Link
                  key={href}
                  href={href}
                  prefetch
                  data-active={active ? "true" : "false"}
                  className="fnl-monitoring-tab shrink-0"
                >
                  {label}
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-foreground"
              disabled={refreshing || !refreshAvailable}
              onClick={runRefresh}
              aria-label="Gegevens vernieuwen"
            >
              {refreshing ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/40 border-t-primary" />
              ) : (
                <RefreshCw className="size-4" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className={
                gscAuthChecked && !gscConnected
                  ? "text-[var(--fnl-warning)] hover:text-[var(--fnl-warning)]"
                  : "text-[#1a5239] hover:bg-[#eaf5ef]/80 hover:text-[#1a5239]"
              }
              onClick={() => accountDialogRef.current?.showModal()}
              aria-label={user?.email ? `Account: ${user.email}` : "Account"}
              title={user?.email ?? "Account"}
            >
              {gscAuthChecked && !gscConnected ? (
                <CircleAlert className="size-4" strokeWidth={2.25} />
              ) : (
                <UserRound className="size-4" strokeWidth={2.25} />
              )}
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[var(--container-max)] px-4 py-6 sm:px-6">
        {children}
      </div>

      <AccountDialog dialogRef={accountDialogRef} user={user} dataConnected={gscConnected} />
    </div>
    </MonitoringAuthContext.Provider>
  );
}

export function MonitoringShell({ children }: { children: ReactNode }) {
  return (
    <MonitoringRefreshProvider>
      <MonitoringShellInner>{children}</MonitoringShellInner>
    </MonitoringRefreshProvider>
  );
}
