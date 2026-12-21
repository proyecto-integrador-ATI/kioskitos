import { apiFetch } from "./api";
import { ApiError } from "./apiError";
import { getToken } from "./auth";
import { addDays, formatLongDate, todayIso } from "./dates";
import { SESSION_EXPIRED_MESSAGE } from "./session";

export type EventLinkType = "Client" | "Project" | "Stage" | "Task";

export const LINK_TYPE_LABELS: Record<EventLinkType, string> = {
  Client: "Cliente",
  Project: "Proyecto",
  Stage: "Etapa",
  Task: "Tarea",
};

export type EventSyncStatus = "Synced" | "Pending";

export type EventSyncError = "NotConnected" | "AuthorizationRevoked" | "CalendarNotFound" | "GoogleUnavailable";

/** Mirrors the backend limits (CalendarEvent.TitleMaxLength, CalendarEvent.DescriptionMaxLength). */
export const EVENT_TITLE_MAX_LENGTH = 200;
export const EVENT_DESCRIPTION_MAX_LENGTH = 2000;

export type EventLinkInfo = {
  type: EventLinkType;
  id: string;
  name: string | null;
  /** Project of a project, stage or task: their pages live under it. Null for a client. */
  projectId: string | null;
};

export type CalendarEvent = {
  id: string;
  title: string;
  description: string | null;
  /** UTC instants. For all-day events: the first day at 00:00 UTC and the day after the last one (exclusive). */
  startsAt: string;
  endsAt: string;
  isAllDay: boolean;
  /** Null when the event has no link, or when the linked entity was deleted. */
  link: EventLinkInfo | null;
  syncStatus: EventSyncStatus;
  syncError: EventSyncError | null;
  googleEventId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CreateEventInput = {
  title: string;
  description?: string;
  startsAt: string;
  endsAt?: string;
  isAllDay: boolean;
  link?: { type: EventLinkType; id: string };
};

/** Edits replace the whole event: a missing link removes it. */
export type UpdateEventInput = CreateEventInput;

const authHeaders = () => ({ Authorization: `Bearer ${getToken()}` });

export const createEvent = (input: CreateEventInput) =>
  apiFetch<CalendarEvent>("/api/events", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });

export const getEvent = (id: string) => apiFetch<CalendarEvent>(`/api/events/${id}`, { headers: authHeaders() });

export type EventListFilter = {
  /** Events that end after this instant (ISO). */
  from?: string;
  /** Events that start before this instant (ISO). */
  to?: string;
  /** Events of this entity and of the entities below it (a project includes its stages and tasks). */
  link?: { type: EventLinkType; id: string };
  limit?: number;
};

/** The user's events in chronological order. */
export function listEvents(filter: EventListFilter = {}) {
  const params = new URLSearchParams();
  if (filter.from) params.set("from", filter.from);
  if (filter.to) params.set("to", filter.to);
  if (filter.link) {
    params.set("linkType", filter.link.type);
    params.set("linkId", filter.link.id);
  }
  if (filter.limit) params.set("limit", String(filter.limit));
  const query = params.toString();
  return apiFetch<CalendarEvent[]>(`/api/events${query ? `?${query}` : ""}`, { headers: authHeaders() });
}

/** Retries creating a pending event in Google Calendar; returns it with its new sync status. */
export const syncEvent = (id: string) =>
  apiFetch<CalendarEvent>(`/api/events/${id}/sync`, { method: "POST", headers: authHeaders() });

/**
 * Saves the changes and updates the event in Google Calendar. If Google fails the change is still
 * saved and the event comes back pending, with the reason.
 */
export const updateEvent = (id: string, input: UpdateEventInput) =>
  apiFetch<CalendarEvent>(`/api/events/${id}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });

/** Deletes the event in Google Calendar and in Kioskitos. If Google fails, nothing is deleted. */
export const deleteEvent = (id: string) =>
  apiFetch<void>(`/api/events/${id}`, { method: "DELETE", headers: authHeaders() });

export type EventDates = {
  isAllDay: boolean;
  startDate: string; // "YYYY-MM-DD"
  startTime: string; // "HH:mm", ignored for all-day events
  endDate: string; // last day, included
  endTime: string;
};

/**
 * Turns the form dates into what the API expects. Timed events are read in the user's time zone
 * and sent as UTC; all-day events are dates at 00:00 UTC, with the end exclusive (like Google).
 */
export function toEventDates(dates: EventDates): Pick<CreateEventInput, "startsAt" | "endsAt" | "isAllDay"> {
  if (dates.isAllDay) {
    return {
      isAllDay: true,
      startsAt: `${dates.startDate}T00:00:00Z`,
      endsAt: `${addDays(dates.endDate, 1)}T00:00:00Z`,
    };
  }
  return {
    isAllDay: false,
    // Without an offset, "YYYY-MM-DDTHH:mm" is read as local time.
    startsAt: new Date(`${dates.startDate}T${dates.startTime}`).toISOString(),
    endsAt: new Date(`${dates.endDate}T${dates.endTime}`).toISOString(),
  };
}

/**
 * The inverse of toEventDates, to fill the form with an event. All-day events give their last day as
 * the end (the API's is exclusive) and the default hours, used if the user turns all-day off.
 */
export function fromEventDates(event: Pick<CalendarEvent, "startsAt" | "endsAt" | "isAllDay">): EventDates {
  if (event.isAllDay) {
    return {
      isAllDay: true,
      startDate: event.startsAt.slice(0, 10),
      startTime: "09:00",
      endDate: addDays(event.endsAt.slice(0, 10), -1),
      endTime: "10:00",
    };
  }
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  return { isAllDay: false, startDate: todayIso(start), startTime: time(start), endDate: todayIso(end), endTime: time(end) };
}

/** "Martes 22 dic 2026, 10:00 – 11:00", "Martes 22 dic 2026 · Todo el día" or a range of days. */
export function formatEventDates(event: Pick<CalendarEvent, "startsAt" | "endsAt" | "isAllDay">): string {
  if (event.isAllDay) {
    // All-day dates are UTC midnights: read them in UTC so the day does not shift.
    const first = event.startsAt.slice(0, 10);
    const last = addDays(event.endsAt.slice(0, 10), -1);
    const label = (date: string) => `${weekday(new Date(`${date}T00:00:00Z`), "UTC")} ${formatLongDate(date)}`;
    return first === last ? `${label(first)} · Todo el día` : `${label(first)} – ${label(last)} · Todo el día`;
  }
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  const label = (date: Date) => `${weekday(date)} ${formatLongDate(todayIso(date))}`;
  return todayIso(start) === todayIso(end)
    ? `${label(start)}, ${time(start)} – ${time(end)}`
    : `${label(start)}, ${time(start)} – ${label(end)}, ${time(end)}`;
}

const weekday = (date: Date, timeZone?: string) =>
  capitalize(new Intl.DateTimeFormat("es-UY", { weekday: "long", timeZone }).format(date));

const time = (date: Date) =>
  `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Page of the linked entity. Stages and tasks live under their project. */
export function linkHref(link: Pick<EventLinkInfo, "type" | "id" | "projectId">): string | null {
  if (link.type === "Client") return `/clients/${link.id}`;
  if (link.type === "Project") return `/projects/${link.id}`;
  if (!link.projectId) return null;
  return link.type === "Stage"
    ? `/projects/${link.projectId}/stages/${link.id}`
    : `/projects/${link.projectId}/tasks/${link.id}`;
}

/** Why a pending event is not in Google Calendar yet, and whether reconnecting is the fix. */
export const SYNC_ERROR_MESSAGES: Record<EventSyncError, { message: string; reconnect: boolean }> = {
  NotConnected: {
    message: "Tu cuenta de Google Calendar no está conectada. Conectala y después reintentá la sincronización.",
    reconnect: true,
  },
  AuthorizationRevoked: {
    message: "Google ya no nos deja usar tu calendario. Volvé a conectar Google Calendar y reintentá.",
    reconnect: true,
  },
  // Reconnecting creates a new "Kioskitos" calendar when the stored one was deleted.
  CalendarNotFound: {
    message:
      "No encontramos el calendario “Kioskitos” en tu Google Calendar; puede que se haya borrado. Volvé a conectar Google Calendar para crearlo de nuevo y reintentá.",
    reconnect: true,
  },
  GoogleUnavailable: {
    message: "Google Calendar no respondió. Probá reintentar la sincronización en un rato.",
    reconnect: false,
  },
};

const EVENT_ERROR_MESSAGES: Record<string, string> = {
  link_not_found: "No encontramos lo que elegiste para vincular. Elegí otro.",
  invalid_dates: "El evento tiene que terminar después de empezar.",
  invalid_data: "Revisá los datos del evento.",
  event_not_found: "El evento ya no existe.",
  event_changed: "El evento cambió mientras lo editabas. Recargá la página y probá de nuevo.",
};

function eventErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback;
  const errorCode = err.problem?.errorCode;
  if (errorCode && EVENT_ERROR_MESSAGES[errorCode]) return EVENT_ERROR_MESSAGES[errorCode];
  if (err.status === 401) return SESSION_EXPIRED_MESSAGE;
  if (err.status === 400) return EVENT_ERROR_MESSAGES.invalid_data;
  return fallback;
}

/** Spanish message for a failed createEvent. */
export const createEventErrorMessage = (err: unknown) =>
  eventErrorMessage(err, "No pudimos crear el evento. Probá de nuevo.");

/** Spanish message for a failed updateEvent. */
export const updateEventErrorMessage = (err: unknown) =>
  eventErrorMessage(err, "No pudimos guardar los cambios. Probá de nuevo.");

const DELETE_ERROR_MESSAGES: Record<string, string> = {
  event_not_found: "Este evento ya no existe.",
  google_reconnect_required:
    "Google ya no nos deja usar tu calendario, así que no eliminamos el evento. Volvé a conectar Google Calendar desde tu perfil y probá de nuevo.",
  google_unavailable: "Google Calendar no respondió, así que no eliminamos el evento. Probá de nuevo en un rato.",
  event_changed: "El evento cambió mientras lo mirabas. Recargá la página para ver los últimos datos.",
};

/** Spanish message for a failed deleteEvent. */
export function deleteEventErrorMessage(err: unknown): string {
  const fallback = "No pudimos eliminar el evento. Probá de nuevo.";
  if (!(err instanceof ApiError)) return fallback;
  const errorCode = err.problem?.errorCode;
  if (errorCode && DELETE_ERROR_MESSAGES[errorCode]) return DELETE_ERROR_MESSAGES[errorCode];
  if (err.status === 401) return "Tu sesión venció. Volvé a iniciar sesión.";
  return fallback;
}
