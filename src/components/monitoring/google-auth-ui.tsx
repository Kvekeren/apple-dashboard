"use client";

import { type RefObject } from "react";
import { CircleAlert, LogOut, UserRound } from "lucide-react";

import { GoogleLogo } from "@/components/google-logo";
import { Button } from "@/components/ui/button";

export type SessionUser = { email: string; name: string };

export const DATA_UNAVAILABLE_TITLE = "Google-koppeling verlopen";
export const DATA_UNAVAILABLE_DESCRIPTION =
  "Je koppeling met GA4 en Search Console werkt niet meer. Log opnieuw in met Google om de cijfers te zien.";

/** Opnieuw inloggen bij Google en daarna terug naar de huidige pagina. */
function relogin() {
  window.location.href = `/api/auth/google?next=${encodeURIComponent(window.location.pathname)}`;
}

/** Dialoog achter het accounticoon: wie is ingelogd, status van de data, uitloggen. */
export function AccountDialog({
  dialogRef,
  user,
  dataConnected,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  user: SessionUser | null;
  dataConnected: boolean;
}) {
  function close() {
    dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      className="fnl-google-dialog w-[calc(100%-2rem)] max-w-sm rounded-[8px] border border-border bg-card p-5 text-card-foreground open:flex open:flex-col"
      onClick={(e) => {
        if (e.target === dialogRef.current) close();
      }}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#eaf5ef] text-[#1a5239]">
          <UserRound className="size-5" strokeWidth={2.25} aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-foreground">
            {user?.name || "Ingelogd"}
          </h2>
          {user?.email && (
            <p className="mt-0.5 truncate text-sm text-muted-foreground">{user.email}</p>
          )}
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {dataConnected
              ? "Je ziet de GA4- en Search Console-cijfers waar jouw Google-account toegang toe heeft."
              : DATA_UNAVAILABLE_DESCRIPTION}
          </p>
        </div>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={close}>
          Sluiten
        </Button>
        {!dataConnected && (
          <Button type="button" size="sm" className="rounded-[4px] font-semibold" onClick={relogin}>
            Opnieuw inloggen
          </Button>
        )}
        <Button
          asChild
          variant="outline"
          size="sm"
          className="text-destructive hover:bg-destructive/5 hover:text-destructive"
        >
          <a href="/api/auth/logout">
            <LogOut className="size-4" />
            Uitloggen
          </a>
        </Button>
      </div>
    </dialog>
  );
}

export function DataUnavailableNotice() {
  return (
    <section className="fnl-card mx-auto max-w-md p-6 text-center" role="status">
      <CircleAlert className="mx-auto size-6 text-[var(--fnl-warning)]" aria-hidden />
      <h2 className="mt-2 text-base font-semibold text-foreground">{DATA_UNAVAILABLE_TITLE}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{DATA_UNAVAILABLE_DESCRIPTION}</p>
      <Button type="button" size="sm" className="mt-4 rounded-[4px] font-semibold" onClick={relogin}>
        <GoogleLogo />
        Opnieuw inloggen met Google
      </Button>
    </section>
  );
}
