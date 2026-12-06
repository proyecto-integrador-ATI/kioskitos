import { apiFetch } from "./api";
import { getToken } from "./auth";
import { formatShortDate } from "./dates";

export type ProjectStatus =
  | "Planning"
  | "InProgress"
  | "Blocked"
  | "InReview"
  | "Finished"
  | "Discarded";

export const STATUS_LABELS: Record<ProjectStatus, string> = {
  Planning: "Planificación",
  InProgress: "En curso",
  Blocked: "Bloqueado",
  InReview: "En revisión",
  Finished: "Finalizado",
  Discarded: "Descartado",
};

export type Tag = { id: string; name: string };

export type StageName = { id: string; name: string };

export type Stage = {
  id: string;
  name: string; // name of its stage type
  position: number; // order inside the project, starting at 0
  description: string | null;
  status: ProjectStatus;
  estimatedHours: number | null;
  dueDate: string | null; // "YYYY-MM-DD"
  hasDeliverable: boolean;
  taskCount: number; // tasks of the stage, whatever their status
};

/** Mirrors the backend limits (StageName.NameMaxLength, Stage.DescriptionMaxLength, Stage.EstimatedHoursMax). */
export const STAGE_NAME_MAX_LENGTH = 100;
export const STAGE_DESCRIPTION_MAX_LENGTH = 2000;
export const STAGE_ESTIMATED_HOURS_MAX = 999_999.99;

export type Project = {
  id: string;
  clientId: string;
  name: string;
  description: string | null;
  objectives: string | null;
  scope: string | null;
  status: ProjectStatus;
  hasStages: boolean;
  createdAt: string;
  updatedAt: string | null;
  dueDate: string | null; // "YYYY-MM-DD"
  tags: Tag[];
  stages: Stage[]; // in order; empty for projects without stages
};

export type ProjectSummary = Pick<Project, "id" | "name" | "status" | "createdAt" | "dueDate" | "tags">;

/** Row of the list of all projects; carries the client because it mixes several. */
export type ProjectListItem = ProjectSummary & { clientId: string; clientName: string };

export type CreateProjectInput = {
  clientId: string;
  name: string;
  description?: string;
  objectives?: string;
  scope?: string;
  hasStages: boolean;
  dueDate?: string;
  status: ProjectStatus;
  tags: string[];
  stages: StageInput[]; // in order; at least one when hasStages is true, each type only once
};

export type StageInput = {
  stageName: string; // an existing stage type is reused ignoring case; otherwise it is created
  description?: string;
  status: ProjectStatus;
  estimatedHours?: number;
  dueDate?: string; // "YYYY-MM-DD"
  hasDeliverable: boolean;
};

/** General data of a project; stages are not edited. */
export type UpdateProjectInput = {
  clientId: string;
  name: string;
  description?: string;
  objectives?: string;
  scope?: string;
  status: ProjectStatus;
  dueDate?: string;
  tags: string[];
};

const authHeaders = () => ({ Authorization: `Bearer ${getToken()}` });

export const createProject = (input: CreateProjectInput) =>
  apiFetch<Project>("/api/projects", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });

export const updateProject = (id: string, input: UpdateProjectInput) =>
  apiFetch<Project>(`/api/projects/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });

/**
 * Changes only the status from the badge menu. The API has no dedicated endpoint, so the
 * project's current general data is sent back unchanged with the new status.
 */
export const changeProjectStatus = (project: Project, status: ProjectStatus) =>
  updateProject(project.id, {
    clientId: project.clientId,
    name: project.name,
    description: project.description ?? undefined,
    objectives: project.objectives ?? undefined,
    scope: project.scope ?? undefined,
    status,
    dueDate: project.dueDate ?? undefined,
    tags: project.tags.map((t) => t.name),
  });

export const getProject = (id: string) =>
  apiFetch<Project>(`/api/projects/${id}`, { headers: authHeaders() });

/** Adds a stage at the end of a project with stages. 404 if the project is not the user's, 409 on conflicts. */
export const addStage = (projectId: string, input: StageInput) =>
  apiFetch<Stage>(`/api/projects/${projectId}/stages`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });

/**
 * Replaces the type and details of a stage; empty optional fields are cleared.
 * 404 if the project or the stage is not the user's, 409 on conflicts.
 */
export const updateStage = (projectId: string, stageId: string, input: StageInput) =>
  apiFetch<Stage>(`/api/projects/${projectId}/stages/${stageId}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });

/**
 * Deletes a stage together with its tasks. 404 if the project or the stage is not the
 * user's, 409 for the generic stage of a project without stages.
 */
export const deleteStage = (projectId: string, stageId: string) =>
  apiFetch<void>(`/api/projects/${projectId}/stages/${stageId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });

/** A saved stage as the input its form edits, to fill the edit dialog. */
export const toStageInput = (stage: Stage): StageInput => ({
  stageName: stage.name,
  description: stage.description ?? undefined,
  status: stage.status,
  estimatedHours: stage.estimatedHours ?? undefined,
  dueDate: stage.dueDate ?? undefined,
  hasDeliverable: stage.hasDeliverable,
});

export const listProjects = () =>
  apiFetch<ProjectListItem[]>("/api/projects", { headers: authHeaders() });

export const listClientProjects = (clientId: string) =>
  apiFetch<ProjectSummary[]>(`/api/clients/${clientId}/projects`, { headers: authHeaders() });

export const listTags = () => apiFetch<Tag[]>("/api/tags", { headers: authHeaders() });

export const listStageNames = () =>
  apiFetch<StageName[]>("/api/stage-names", { headers: authHeaders() });

const hoursFormat = new Intl.NumberFormat("es-UY", { maximumFractionDigits: 2 });

/**
 * Optional details of a stage (saved or still in a form), only the ones that are filled.
 * The task count only exists for saved stages, so drafts never show it.
 */
export function stageDetails(
  stage: Pick<StageInput, "hasDeliverable"> & {
    estimatedHours?: number | null;
    dueDate?: string | null;
    taskCount?: number;
  },
): string[] {
  return [
    stage.taskCount != null && `${stage.taskCount} ${stage.taskCount === 1 ? "tarea" : "tareas"}`,
    stage.estimatedHours != null && `${hoursFormat.format(stage.estimatedHours)} h estimadas`,
    stage.dueDate && `Entrega ${formatShortDate(stage.dueDate)}`,
    stage.hasDeliverable && "Con entregable",
  ].filter((detail): detail is string => typeof detail === "string");
}
