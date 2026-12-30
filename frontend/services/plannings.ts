// Planning blocks of a task (KSK-53): time the user plans to work on it. They live only in
// Kioskitos: they never change the task and never go to Google Calendar.

import { apiFetch } from "./api";
import { ApiError } from "./apiError";
import { getToken } from "./auth";
import { addDays, todayIso } from "./dates";
import { SESSION_EXPIRED_MESSAGE } from "./session";

/** A block as the API returns it. UTC instants; all-day blocks go from 00:00 UTC to the next day's 00:00 UTC. */
export type TaskPlanning = {
  id: string;
  startsAt: string;
  endsAt: string;
  isAllDay: boolean;
};

/** Body of POST /plannings and PUT /plannings/{id}. */
export type PlanningInput = Pick<TaskPlanning, "startsAt" | "endsAt" | "isAllDay">;

/**
 * What the planning form edits: one day and, optionally, a time range. Without times the block
 * takes the whole day. Times are "HH:mm" in local time.
 */
export type PlanningDraft = { date: string; startTime: string; endTime: string };

const authHeaders = () => ({ Authorization: `Bearer ${getToken()}` });

const planningsPath = (projectId: string, taskId: string) => `/api/projects/${projectId}/tasks/${taskId}/plannings`;

export const planTask = (projectId: string, taskId: string, input: PlanningInput) =>
  apiFetch<TaskPlanning>(planningsPath(projectId, taskId), {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });

export const reschedulePlanning = (projectId: string, taskId: string, planningId: string, input: PlanningInput) =>
  apiFetch<TaskPlanning>(`${planningsPath(projectId, taskId)}/${planningId}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });

export const removePlanning = (projectId: string, taskId: string, planningId: string) =>
  apiFetch<void>(`${planningsPath(projectId, taskId)}/${planningId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });

/** The form's day and times as the API expects them. */
export function toPlanningInput(draft: PlanningDraft): PlanningInput {
  if (!draft.startTime && !draft.endTime) {
    // All-day blocks are UTC midnights, like all-day events, so the day never shifts.
    return { isAllDay: true, startsAt: `${draft.date}T00:00:00Z`, endsAt: `${addDays(draft.date, 1)}T00:00:00Z` };
  }
  return {
    isAllDay: false,
    // Without an offset, "YYYY-MM-DDTHH:mm" is read as local time.
    startsAt: new Date(`${draft.date}T${draft.startTime}`).toISOString(),
    endsAt: new Date(`${draft.date}T${draft.endTime}`).toISOString(),
  };
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** A block as the form shows it, to move it. */
export function toPlanningDraft(planning: PlanningInput): PlanningDraft {
  if (planning.isAllDay) return { date: planning.startsAt.slice(0, 10), startTime: "", endTime: "" };
  const start = new Date(planning.startsAt);
  return { date: todayIso(start), startTime: hhmm(start), endTime: hhmm(new Date(planning.endsAt)) };
}

/** "HH:mm" for minutes since midnight; capped at 23:59 so a block never ends on the next day. */
export function minutesToTime(minutes: number): string {
  const capped = Math.min(Math.max(minutes, 0), 23 * 60 + 59);
  return `${String(Math.floor(capped / 60)).padStart(2, "0")}:${String(capped % 60).padStart(2, "0")}`;
}

/**
 * Suggested block when the user picks a time: it lasts the task's estimated hours, or one hour
 * when the task has no estimate (or the user is not planning a task yet).
 */
export function suggestedDraft(date: string, startMinutes: number, estimatedHours?: number | null): PlanningDraft {
  const length = estimatedHours && estimatedHours > 0 ? Math.round(estimatedHours * 60) : 60;
  return { date, startTime: minutesToTime(startMinutes), endTime: minutesToTime(startMinutes + length) };
}

/** Whether any block ends after `since` (the start of today): otherwise the task is "Por planificar". */
export const hasPlanningFrom = (plannings: Pick<TaskPlanning, "endsAt">[], since: Date) =>
  plannings.some((p) => new Date(p.endsAt) > since);

const PLANNING_ERROR_MESSAGES: Record<string, string> = {
  invalid_slot: "Revisá la fecha y el horario: el fin tiene que ser posterior al inicio.",
  task_not_found: "La tarea ya no existe. Actualizamos tu lista.",
  planning_not_found: "Ese bloque ya no existe. Actualizamos tu planificación.",
};

/** Whether the task or the block is gone (404): the lists behind the modal must reload. */
export const isPlanningGone = (err: unknown) => err instanceof ApiError && err.status === 404;

/** Spanish message for a failed planTask, reschedulePlanning or removePlanning. */
export function planningErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback;
  const errorCode = err.problem?.errorCode;
  if (errorCode && PLANNING_ERROR_MESSAGES[errorCode]) return PLANNING_ERROR_MESSAGES[errorCode];
  if (err.status === 401) return SESSION_EXPIRED_MESSAGE;
  if (err.status === 400) return PLANNING_ERROR_MESSAGES.invalid_slot;
  return fallback;
}
