"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError } from "../services/apiError";
import { formatDate, STATUS_LABELS, type ProjectStatus, type Stage } from "../services/projects";
import {
  changeTaskStatus,
  formatHours,
  listProjectTasks,
  listStageTasks,
  type ProjectTaskSummary,
} from "../services/tasks";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; tasks: ProjectTaskSummary[] }
  | { kind: "error"; message: string };

type Props = {
  projectId: string;
  /** Named stages of the project, in order; empty for projects without stages. */
  stages: Stage[];
  /** When set, only that stage's tasks are listed, without grouping. */
  stageId?: string;
};

const STATUSES = Object.keys(STATUS_LABELS) as ProjectStatus[];

export function TasksSection({ projectId, stages, stageId }: Props) {
  const [status, setStatus] = useState<ProjectStatus | "">("");
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let current = true;
    const filter = status || undefined;
    const request = stageId
      ? listStageTasks(projectId, stageId, filter)
      : listProjectTasks(projectId, filter);
    request
      .then((tasks) => {
        if (current) setState({ kind: "loaded", tasks });
      })
      .catch((e) => {
        if (!current) return;
        setState({
          kind: "error",
          message:
            e instanceof ApiError && e.status === 404
              ? stageId
                ? "La etapa no existe."
                : "El proyecto no existe."
              : "No pudimos cargar las tareas.",
        });
      });
    return () => {
      current = false;
    };
  }, [projectId, stageId, status]);

  // Keeps the list in line with the change; with a filter, a task that no longer matches leaves it.
  function handleStatusChanged(taskId: string, newStatus: ProjectStatus) {
    setState((prev) => {
      if (prev.kind !== "loaded") return prev;
      const tasks = prev.tasks
        .map((t) => (t.id === taskId ? { ...t, status: newStatus } : t))
        .filter((t) => !status || t.status === status);
      return { kind: "loaded", tasks };
    });
  }

  const newTaskHref = `/projects/${projectId}/tasks/new${stageId ? `?stageId=${stageId}` : ""}`;

  return (
    <section className="mt-8" aria-labelledby="tasks-heading">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="tasks-heading" className="text-xl font-bold">
          Tareas
        </h2>
        <label className="flex items-center gap-2 text-sm">
          Filtrar por estado
          <select
            value={status}
            onChange={(e) => {
              setState({ kind: "loading" });
              setStatus(e.target.value as ProjectStatus | "");
            }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1"
          >
            <option value="">Todos los estados</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4">
        {state.kind === "loading" && <p className="text-slate-600">Cargando tareas…</p>}
        {state.kind === "error" && (
          <p role="alert" className="text-red-700">
            {state.message}
          </p>
        )}
        {state.kind === "loaded" &&
          (state.tasks.length === 0 ? (
            <EmptyState filtered={status !== ""} newTaskHref={newTaskHref} />
          ) : stages.length > 0 && !stageId ? (
            <GroupedByStage
              projectId={projectId}
              stages={stages}
              tasks={state.tasks}
              onStatusChanged={handleStatusChanged}
            />
          ) : (
            <TaskList projectId={projectId} tasks={state.tasks} onStatusChanged={handleStatusChanged} />
          ))}
      </div>
    </section>
  );
}

function EmptyState({ filtered, newTaskHref }: { filtered: boolean; newTaskHref: string }) {
  if (filtered) return <p className="text-slate-600">No hay tareas con ese estado.</p>;

  return (
    <div className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-600">
      <p>Todavía no hay tareas.</p>
      <Link href={newTaskHref} className="mt-2 inline-block font-medium text-slate-900 hover:underline">
        Crear una tarea
      </Link>
    </div>
  );
}

function GroupedByStage({
  projectId,
  stages,
  tasks,
  onStatusChanged,
}: {
  stages: Stage[];
} & TaskListProps) {
  return (
    <div className="flex flex-col gap-6">
      {stages.map((stage) => {
        const stageTasks = tasks.filter((t) => t.stageId === stage.id);
        return (
          <div key={stage.id}>
            <h3 className="font-semibold">
              <Link href={`/projects/${projectId}/stages/${stage.id}`} className="hover:underline">
                {stage.name}
              </Link>
            </h3>
            <div className="mt-2">
              {stageTasks.length > 0 ? (
                <TaskList projectId={projectId} tasks={stageTasks} onStatusChanged={onStatusChanged} />
              ) : (
                <p className="text-sm text-slate-600">Sin tareas en esta etapa.</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

type TaskListProps = {
  projectId: string;
  tasks: ProjectTaskSummary[];
  onStatusChanged: (taskId: string, status: ProjectStatus) => void;
};

function TaskList({ projectId, tasks, onStatusChanged }: TaskListProps) {
  return (
    <ul className="flex flex-col gap-2">
      {tasks.map((t) => (
        <li key={t.id} className="rounded-md border border-slate-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href={`/projects/${projectId}/tasks/${t.id}`} className="font-medium hover:underline">
              {t.name}
            </Link>
            <QuickStatus projectId={projectId} task={t} onChanged={onStatusChanged} />
          </div>
          <p className="text-sm text-slate-600">
            {`Entrega: ${t.dueDate ? formatDate(t.dueDate) : "sin fecha"}`}
            {` · ${formatHours(t)}`}
            {t.hasDeliverable && " · Con entregable"}
          </p>
          {t.tags.length > 0 && (
            <p className="text-sm text-slate-600">Etiquetas: {t.tags.map((tag) => tag.name).join(", ")}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

type QuickStatusProps = {
  projectId: string;
  task: ProjectTaskSummary;
  onChanged: (taskId: string, status: ProjectStatus) => void;
};

/** Changes the task status right from the list, without opening the form. */
function QuickStatus({ projectId, task, onChanged }: QuickStatusProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(status: ProjectStatus) {
    setSaving(true);
    setError(null);
    try {
      await changeTaskStatus(projectId, task.id, status);
      onChanged(task.id, status);
    } catch {
      // The select is controlled by task.status, so it goes back to the saved value.
      setError("No pudimos cambiar el estado. Probá de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <select
        aria-label={`Estado de ${task.name}`}
        value={task.status}
        disabled={saving}
        onChange={(e) => change(e.target.value as ProjectStatus)}
        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm disabled:opacity-50"
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
