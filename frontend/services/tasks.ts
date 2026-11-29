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