"use client";

import { type ReactNode } from "react";

import { DataUnavailableNotice } from "@/components/monitoring/google-auth-ui";
import { useMonitoringAuth } from "@/components/monitoring/monitoring-shell";

/** Toont de pagina alleen als de koppeling via het serviceaccount werkt (inloggen zelf regelt proxy.ts). */
export function MonitoringAuthGate({ children }: { children: ReactNode }) {
  const { gscConnected, gscAuthChecked } = useMonitoringAuth();

  if (!gscAuthChecked) {
    return <div className="py-16 text-center text-sm text-muted-foreground">Laden…</div>;
  }

  if (!gscConnected) return <DataUnavailableNotice />;

  return <>{children}</>;
}
