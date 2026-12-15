"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { AppShell } from "../../../components/AppShell";
import { Button } from "../../../components/Button";
import { EditEventModal } from "../../../components/EditEventModal";
import { EventDoneBadge, EventSyncPanel } from "../../../components/EventSyncStatus";
import { Alert, LoadError, Loading, Notice } from "../../../components/Feedback";
import { PageHeader } from "../../../components/PageHeader";
import { ScheduleEventButton } from "../../../components/ScheduleEventButton";
import { ApiError } from "../../../services/apiError";
import { getToken } from "../../../services/auth";
import {
  formatEventDates,
  getEvent,
  LINK_TYPE_LABELS,
  linkHref,
  setEventDone,
  updateEventErrorMessage,
  type CalendarEvent,
} from "../../../services/events";
import { takeNotice } from "../../../services/notice";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; event: CalendarEvent }
  | { kind: "error"; message: string };

function EventDetail() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [notice, setNoticeMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [togglingDone, setTogglingDone] = useState(false);
  const [doneError, setDoneError] = useState<string | null>(null);

  // cacheComponents hides the page instead of unmounting it: drop the one-shot messages and the modal.
  useLayoutEffect(
    () => () => {
      setNoticeMessage(null);
      setDoneError(null);
      setEditing(false);
    },
    [],
  );

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    let current = true;
    getEvent(id)
      .then((event) => {
        if (!current) return;
        setNoticeMessage(takeNotice()); // set by "Nuevo evento" after creating it
        setState({ kind: "loaded", event });
      })
      .catch((e) => {
        if (!current) return;
        setState({
          kind: "error",
          message: e instanceof ApiError && e.status === 404 ? "El evento no existe." : "No pudimos cargar el evento.",
        });
      });
    return () => {
      current = false;
    };
  }, [id, router]);

  const breadcrumb = [{ label: "Planificación", href: "/planning" }, { label: "Evento" }];

  if (state.kind !== "loaded") {
    return (
      <>
        <PageHeader title="Evento" breadcrumb={breadcrumb} />
        {state.kind === "loading" ? <Loading /> : <LoadError message={state.message} />}
      </>
    );
  }

  const { event } = state;
  const href = event.link && linkHref(event.link);

  function edited(updated: CalendarEvent) {
    setState({ kind: "loaded", event: updated });
    setDoneError(null);
    // The sync panel below explains why a pending change is not in Google and offers the retry.
    setNoticeMessage(
      updated.syncStatus === "Synced"
        ? "Guardamos los cambios y los actualizamos en Google Calendar."
        : "Guardamos los cambios en Kioskitos, pero no pudimos actualizarlos en Google Calendar.",
    );
  }

  async function toggleDone() {
    setTogglingDone(true);
    setDoneError(null);
    setNoticeMessage(null);
    try {
      setState({ kind: "loaded", event: await setEventDone(event.id, !event.isDone) });
    } catch (err) {
      setDoneError(updateEventErrorMessage(err));
    } finally {
      setTogglingDone(false);
    }
  }

  return (
    <>
      <PageHeader
        title={event.title}
        breadcrumb={breadcrumb}
        badge={event.isDone && <EventDoneBadge />}
        actions={
          <>
            <Button variant="secondary" onClick={toggleDone} disabled={togglingDone}>
              {togglingDone ? "Guardando…" : event.isDone ? "Desmarcar realizado" : "Marcar como realizado"}
            </Button>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Editar evento
            </Button>
            <ScheduleEventButton />
          </>
        }
      />
      {notice && <Notice>{notice}</Notice>}
      {doneError && <Alert>{doneError}</Alert>}

      <dl className="flex max-w-[720px] flex-col gap-3 text-small">
        <DataRow label="Cuándo">{formatEventDates(event)}</DataRow>
        <DataRow label="Vinculado a">
          {event.link ? (
            <>
              {LINK_TYPE_LABELS[event.link.type]}:{" "}
              {href ? (
                <Link href={href} className="underline">
                  {event.link.name ?? "—"}
                </Link>
              ) : (
                (event.link.name ?? "—")
              )}
            </>
          ) : (
            "Sin vínculo"
          )}
        </DataRow>
        <DataRow label="Descripción">
          <span className="whitespace-pre-line">{event.description ?? "—"}</span>
        </DataRow>
      </dl>

      <div className="max-w-[720px]">
        <EventSyncPanel event={event} onSynced={(updated) => setState({ kind: "loaded", event: updated })} />
      </div>

      {editing && <EditEventModal event={event} onClose={() => setEditing(false)} onSaved={edited} />}
    </>
  );
}

function DataRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-4">
      <dt className="w-28 shrink-0 text-secondary">{label}</dt>
      <dd className="min-w-0 text-green">{children}</dd>
    </div>
  );
}

export default function EventPage() {
  return (
    <AppShell active="Planificación">
      {/* useParams needs a Suspense boundary because cacheComponents is enabled. */}
      <Suspense fallback={<Loading />}>
        <EventDetail />
      </Suspense>
    </AppShell>
  );
}
