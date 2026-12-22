import { apiFetch } from "./api";
import { ApiError } from "./apiError";
import { getToken } from "./auth";
import type { TaskPlanning } from "./plannings";
import type { ProjectStatus, Tag } from "./projects";
import { SESSION_EXPIRED_MESSAGE } from "./session";

export type TaskPriority = "Low" | "Medium" | "High";

/** From lowest to highest, the order of the priority picker. */
export const PRIORITIES: TaskPriority[] = ["Low", "Medium", "High"];

/** Short Spanish label ("Alta"); the full one is "Prioridad alta". */
export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  Low: "Baja",
  Medium: "Media",
  High: "Alta",
};

export type ProjectTask = {
  id: string;
  projectId: string;
  stageId: string | null; // null for projects without stages
  name: string;
  description: string | null;
  status: ProjectStatus;
  priority: TaskPriority;
  estimatedHours: number | null;
  loggedHours: number;
  createdAt: string;
  updatedAt: string;
  dueDate: string | null; // "YYYY-MM-DD"
  hasDeliverable: boolean;
  comments: string | null;
  tags: Tag[];
  /** Its planning blocks, past and upcoming, by start. */
  plannings: TaskPlanning[];
};

/** Task row of a list: no long texts. */
export type ProjectTaskSummary = Pick<
  ProjectTask,
  | "id"
  | "stageId"
  | "name"
  | "status"
  | "priority"
  | "estimatedHours"
  | "loggedHours"
  | "createdAt"
  | "dueDate"
  | "hasDeliverable"
  | "tags"
>;

export type CreateTaskInput = {
  stageId?: string; // required for projects with stages, omitted otherwise
  name: string;
  description?: string;
  status: ProjectStatus;
  priority: TaskPriority;
  estimatedHours?: number;
  dueDate?: string;
  hasDeliverable: boolean;
  comments?: string;
  tags: string[];
};

const authHeaders = () => ({ Authorization: `Bearer ${getToken()}` });

export const createTask = (projectId: string, input: CreateTaskInput) =>
  apiFetch<ProjectTask>(`/api/projects/${projectId}/tasks`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });

const CREATE_ERROR_MESSAGES: Record<string, string> = {
  project_not_found: "El proyecto no existe.",
  invalid_stage: "Elegí una etapa del proyecto.",
  invalid_data: "Revisá los datos de la tarea.",
};

/** Spanish message for a failed createTask. */
export function createTaskErrorMessage(err: unknown): string {
  const fallback = "No pudimos crear la tarea. Probá de nuevo.";
  if (!(err instanceof ApiError)) return fallback;
  const errorCode = err.problem?.errorCode;
  if (errorCode && CREATE_ERROR_MESSAGES[errorCode]) return CREATE_ERROR_MESSAGES[errorCode];
  if (err.status === 401) return SESSION_EXPIRED_MESSAGE;
  if (err.status === 400) return CREATE_ERROR_MESSAGES.invalid_data;
  return fallback;
}

const statusQuery =(status?: ProjectStatus) => (status ? `?status=${status}` : "");

/** Tasks of every stage of the project, sorted by due date and then by creation date. */
export const listProjectTasks = (projectId: string, status?: ProjectStatus) =>
  apiFetch<ProjectTaskSummary[]>(`/api/projects/${projectId}/tasks${statusQuery(status)}`, {
    headers: authHeaders(),
  });

export const listStageTasks = (projectId: string, stageId: string, status?: ProjectStatus) =>
  apiFetch<ProjectTaskSummary[]>(
    `/api/projects/${projectId}/stages/${stageId}/tasks${statusQuery(status)}`,
    { headers: authHeaders() },
  );

export const getTask = (projectId: string, taskId: string) =>
  apiFetch<ProjectTask>(`/api/projects/${projectId}/tasks/${taskId}`, { headers: authHeaders() });

/** "6 h estimadas · 2 h registradas"; estimated hours are optional. */
export function formatHours(task: Pick<ProjectTask, "estimatedHours" | "loggedHours">): string {
  const estimated = task.estimatedHours === null ? "Sin estimar" : `${task.estimatedHours} h estimadas`;
  return `${estimated} · ${task.loggedHours} h registradas`;
}

/** Second line of a task post-it inside a stage: "6 h · Con entregable". */
export function taskSummary(task: Pick<ProjectTask, "estimatedHours" | "hasDeliverable">): string {
  const details = [
    task.estimatedHours !== null && `${task.estimatedHours} h`,
    task.hasDeliverable && "Con entregable",
  ].filter((d): d is string => typeof d === "string");
  return details.length > 0 ? details.join(" · ") : "Sin estimar";
}

/** Finished and discarded tasks are no longer pending. */
export const isPending = (task: Pick<ProjectTask, "status">) =>
  task.status !== "Finished" && task.status !== "Discarded";

/**
 * A task of any of the user's projects, as the planning screen shows it (GET /api/tasks). In the
 * calendar each item is one planning block, so a task planned on two days comes twice.
 */
export type UserTask = {
  id: string;
  name: string;
  projectId: string;
  projectName: string;
  clientName: string;
  stageId: string | null; // null for the generic stage of projects without stages
  stageName: string | null;
  status: ProjectStatus;
  priority: TaskPriority;
  dueDate: string | null; // "YYYY-MM-DD"
  /** The block's start and end, UTC instants (e.g. "2026-12-16T12:00:00Z"); null in the lists. */
  plannedStart: string | null;
  plannedEnd: string | null;
  /** The block shown; null in the lists. */
  planningId: string | null;
  /** All-day block: from 00:00 UTC to the next day's 00:00 UTC, like all-day events. */
  isAllDay: boolean;
  estimatedHours: number | null;
};

/**
 * Planning blocks that overlap [from, to), one item each, ordered by start. The dates travel as UTC
 * ("...Z") so no "+" offset can be misread as a space in the query string.
 */
export const listPlannedTasks = (from: Date, to: Date) => {
  const params = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
  return apiFetch<UserTask[]>(`/api/tasks?${params}`, { headers: authHeaders() });
};

/**
 * "Tareas por planificar": pending tasks with no block ending after `since`, ordered by priority
 * (highest first), due date and name. The server does not know the user's time zone, so `since`
 * is the start of the local day: a task planned only on past days shows up again.
 */
export const listUnplannedTasks = (since: Date) => {
  const params = new URLSearchParams({ unplanned: "true", since: since.toISOString() });
  return apiFetch<UserTask[]>(`/api/tasks?${params}`, { headers: authHeaders() });
};

/** Every pending task once, planned or not: a task can be planned several times. */
export const listPendingTasks = () => apiFetch<UserTask[]>("/api/tasks?pending=true", { headers: authHeaders() });

/** Same fields as when creating; logged hours are never sent, they come from time logging. */
export type UpdateTaskInput = CreateTaskInput;

export const updateTask = (projectId: string, taskId: string, input: UpdateTaskInput) =>
  apiFetch<ProjectTask>(`/api/projects/${projectId}/tasks/${taskId}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });

export const deleteTask = (projectId: string, taskId: string) =>
  apiFetch<void>(`/api/projects/${projectId}/tasks/${taskId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });

/** Changes only the status, for the quick selector of the lists. */
export const changeTaskStatus = (projectId: string, taskId: string, status: ProjectStatus) =>
  apiFetch<ProjectTask>(`/api/projects/${projectId}/tasks/${taskId}/status`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ status }),
  });
