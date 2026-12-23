import { apiFetch } from "./api";
import { getToken } from "./auth";
import type { ProjectStatus } from "./projects";

export type Progress = {
  finished: number;
  total: number; // without the discarded tasks
  percentage: number;
};

export type StageProgress = Progress & { id: string; name: string; status: ProjectStatus };

export type UpcomingTask = {
  id: string;
  name: string;
  stageName: string | null; // null for projects without stages
  dueDate: string; // "YYYY-MM-DD"
};

/** Progress of a project (GET /api/projects/{id}/summary). */
export type ProjectProgress = {
  tasks: Progress & { byStatus: { status: ProjectStatus; count: number }[] }; // every status, even with 0
  stages: StageProgress[]; // in order; empty for projects without stages
  upcomingTasks: UpcomingTask[]; // pending tasks, closest due date first
};

export const getProjectProgress = (projectId: string) =>
  apiFetch<ProjectProgress>(`/api/projects/${encodeURIComponent(projectId)}/summary`, {
    headers: { Authorization: `Bearer ${getToken()}` },
  });
