import { apiFetch } from "./api";
import { getToken } from "./auth";
import type { ProjectStatus, Tag } from "./projects";

export type ProjectTask = {
  id: string;
  projectId: string;
  stageId: string | null; // null for projects without stages
  name: string;
  description: string | null;
  status: ProjectStatus;
  estimatedHours: number | null;
  loggedHours: number;
  createdAt: string;
  updatedAt: string;
  dueDate: string | null; // "YYYY-MM-DD"
  hasDeliverable: boolean;
  comments: string | null;
  tags: Tag[];
};

/** Task row of a list: no long texts. */
export type ProjectTaskSummary = Pick<
  ProjectTask,
  | "id"
  | "stageId"
  | "name"
  | "status"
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

const statusQuery = (status?: ProjectStatus) => (status ? `?status=${status}` : "");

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

/** "4 estimadas / 0 registradas"; estimated hours are optional. */
export function formatHours(task: Pick<ProjectTask, "estimatedHours" | "loggedHours">): string {
  const estimated = task.estimatedHours === null ? "Sin estimar" : `${task.estimatedHours} h estimadas`;
  return `${estimated} / ${task.loggedHours} h registradas`;
}
/** Same fields as when creating; logged hours are never sent, they come from time logging. */
export type UpdateTaskInput = CreateTaskInput;

export const updateTask = (projectId: string, taskId: string, input: UpdateTaskInput) =>
  apiFetch<ProjectTask>(`/api/projects/${projectId}/tasks/${taskId}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });

/** Changes only the status, for the quick selector of the lists. */
export const changeTaskStatus = (projectId: string, taskId: string, status: ProjectStatus) =>
  apiFetch<ProjectTask>(`/api/projects/${projectId}/tasks/${taskId}/status`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ status }),
  });
