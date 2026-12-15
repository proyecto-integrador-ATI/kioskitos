"use client";

import { useState } from "react";
import { SYNC_ERROR_MESSAGES, syncEvent, type CalendarEvent } from "../services/events";
import { ApiError } from "../services/apiError";
import { Button, ButtonLink } from "./Button";
import { Alert } from "./Feedback";

/** Small pill: "En Google Calendar" or "Pendiente de sincronizar". */
export function EventSyncBadge({ status }: { status: CalendarEvent["syncStatus"] }) {
  const synced = status === "Synced";
  return (
    <span
      className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-caption ${
        synced ? "border-green bg-selected text-green" : "border-red bg-white text-red"
      }`}
    >
      <span aria-hidden="true" className={`size-2 rounded-full ${synced ? "bg-green" : "bg-red"}`} />
      {synced ? "En Google Calendar" : "Pendiente de sincronizar"}
    </span>
  );
}

/** "Realizado" pill of a done event. */
export function EventDoneBadge() {
  return <span className="rounded-full border border-line bg-selected px-3 py-1 text-caption text-green">Realizado</span>;
}

type EventSyncPanelProps = {
  event: CalendarEvent;
  /** Called with the event returned by the retry, synced or still pending. */
  onSynced: (event: CalendarEvent) => void;
};

/** Sync status of an event and, while it is pending, why and a "Reintentar sincronización" button. */
export function EventSyncPanel({ event, onSynced }: EventSyncPanelProps) {
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function retry() {
    setSyncing(true);
    setError(null);
    try {
      onSynced(await syncEvent(event.id));
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 401
          ? "Tu sesión venció. Volvé a iniciar sesión."
          : "No pudimos reintentar la sincronización. Probá de nuevo.",
      );
    } finally {
      setSyncing(false);
    }
  }

  if (event.syncStatus === "Synced") {
    return (
      <section aria-label="Sincronización" className="flex flex-col gap-2">
        <EventSyncBadge status="Synced" />
        <a href="https://calendar.google.com" target="_blank" rel="noreferrer" className="w-fit text-small text-green underline">
          Abrir Google Calendar
        </a>
      </section>
    );
  }

  const reason = event.syncError ? SYNC_ERROR_MESSAGES[event.syncError] : SYNC_ERROR_MESSAGES.GoogleUnavailable;

  return (
    <section aria-label="Sincronización" className="flex flex-col gap-3 rounded-[10px] border border-line bg-white p-4">
      <EventSyncBadge status="Pending" />
      <p className="text-small text-green">
        {/* With a Google id the event is in Google already: what is missing is the last change. */}
        {event.googleEventId
          ? "Guardamos los cambios en Kioskitos, pero todavía no están en tu Google Calendar."
          : "Guardamos el evento en Kioskitos, pero todavía no está en tu Google Calendar."}{" "}
        {reason.message}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={retry} disabled={syncing}>
          {syncing ? "Sincronizando…" : "Reintentar sincronización"}
        </Button>
        {reason.reconnect && (
          <ButtonLink variant="ghost" href="/profile">
            Conectar Google Calendar
          </ButtonLink>
        )}
      </div>
      {error && <Alert>{error}</Alert>}
    </section>
  );
}
