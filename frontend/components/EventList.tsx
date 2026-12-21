"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ApiError } from "../services/apiError";
import { listEvents, type CalendarEvent, type EventLinkType } from "../services/events";
import { EventCard } from "./EventCard";
import { EmptyState, LoadError, Loading } from "./Feedback";
import { SESSION_EXPIRED_MESSAGE } from "../services/session";

type EventListProps = {
  /** Events of this entity and of the ones below it; all the user's events without it. */
  link?: { type: EventLinkType; id: string };
  /** "upcoming": the events that have not ended by the start of today. "today": the ones that happen today. */
  range?: "all" | "upcoming" | "today";
  /** Changing it reloads the list, e.g. after creating an event. */
  reloadKey?: number;
  /** Shown above the list. Without emptyTitle it is only shown when there are events. */
  heading?: ReactNode;
  /** Without it, an empty list renders nothing (nor while it loads). */
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  showLink?: boolean;
};

type State =
  | { kind: "loading" }
  | { kind: "loaded"; events: CalendarEvent[] }
  | { kind: "error"; message: string };

/** Events in chronological order as cards, with loading, empty and error states. */
export function EventList({
  link,
  range = "all",
  reloadKey = 0,
  heading,
  emptyTitle,
  emptyDescription,
  emptyAction,
  showLink,
}: EventListProps) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const linkType = link?.type;
  const linkId = link?.id;

  useEffect(() => {
    let current = true;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfTomorrow = new Date(startOfToday);
    startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);
    listEvents({
      from: range === "all" ? undefined : startOfToday.toISOString(),
      to: range === "today" ? startOfTomorrow.toISOString() : undefined,
      link: linkType && linkId ? { type: linkType, id: linkId } : undefined,
    })
      .then((events) => current && setState({ kind: "loaded", events }))
      .catch((e) => {
        if (!current) return;
        setState({
          kind: "error",
          message:
            e instanceof ApiError && e.status === 401
              ? SESSION_EXPIRED_MESSAGE
              : "No pudimos cargar los eventos.",
        });
      });
    return () => {
      current = false;
    };
  }, [linkType, linkId, range, reloadKey, attempt]);

  if (state.kind === "loading") return emptyTitle ? <Loading>Cargando eventos…</Loading> : null;

  if (state.kind === "loaded" && state.events.length === 0) {
    return emptyTitle ? (
      <>
        {heading}
        <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
      </>
    ) : null;
  }

  return (
    <>
      {heading}
      {state.kind === "error" ? (
        <LoadError
          message={state.message}
          onRetry={() => {
            setState({ kind: "loading" });
            setAttempt((n) => n + 1);
          }}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {state.events.map((event) => (
            <li key={event.id}>
              <EventCard event={event} showLink={showLink} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
