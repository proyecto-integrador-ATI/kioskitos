"use client";

import { useEffect, useState } from "react";
import { ApiError } from "../services/apiError";
import { dueInfo } from "../services/dates";
import { stageDetails, STATUS_LABELS, type ProjectStatus, type Stage } from "../services/projects";
import {
  changeTaskStatus,
  isPending,
  listProjectTasks,
  listStageTasks,
  taskSummary,
  type ProjectTaskSummary,
} from "../services/tasks";
import { Button } from "./Button";
import { Alert, EmptyState, LoadError, Loading } from "./Feedback";
import { Select } from "./Field";
import { StageHeader } from "./StageHeader";
import { TaskPostIt } from "./TaskPostIt";

// The status filter belongs to the request it was made with, so a stale response is never shown.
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
  /** Task open in the TaskPanel, drawn as selected. */
  selectedTaskId?: string | null;
  /** Opens a task in the TaskPanel. */
  onOpenTask: (taskId: string) => void;
  /** Creates a task, in the given stage when there is one. */
  onAddTask: (stageId?: string) => void;
  /** Changing it reloads the tasks (e.g. after creating one or changing it in the panel). */
  reloadKey?: number;
};

const STATUSES = Object.keys(STATUS_LABELS) as ProjectStatus[];

/** Tasks of a project as post-its, grouped under the header of their stage. */
export function TasksSection({ projectId, stages, stageId, selectedTaskId, onOpenTask, onAddTask, reloadKey = 0 }: Props) {
  const [status, setStatus] = useState<ProjectStatus | "">("");
  const [state, setState] = useState<State>({ kind: "loading" });
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    const filter = status || undefined;
    const request = stageId ? listStageTasks(projectId, stageId, filter) : listProjectTasks(projectId, filter);
    request
      .then((tasks) => current && setState({ kind: "loaded", tasks }))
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
  }, [projectId, stageId, status, reloadKey]);

  /** Quick status change from the post-it badge. */
  async function changeStatus(taskId: string, newStatus: ProjectStatus) {
    setSavingId(taskId);
    setStatusError(null);
    try {
      await changeTaskStatus(projectId, taskId, newStatus);
      // With a filter, a task that no longer matches leaves the list.
      setState((prev) =>
        prev.kind !== "loaded"
          ? prev
          : {
              kind: "loaded",
              tasks: prev.tasks
                .map((t) => (t.id === taskId ? { ...t, status: newStatus } : t))
                .filter((t) => !status || t.status === status),
            },
      );
    } catch {
      // The badge is controlled by the task status, so it goes back to the saved value.
      setStatusError("No pudimos cambiar el estado. Probá de nuevo.");
    } finally {
      setSavingId(null);
    }
  }

  function toggle(id: string) {
    setCollapsed((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));
  }

  const postIts = (tasks: ProjectTaskSummary[]) => (
    <div className="flex flex-wrap gap-4">
      {tasks.map((task, i) => {
        const due = dueInfo(task.dueDate);
        return (
          <TaskPostIt
            key={task.id}
            index={i}
            size="small"
            name={task.name}
            context={taskSummary(task)}
            due={due.label}
            overdue={due.overdue && isPending(task)}
            status={task.status}
            priority={task.priority}
            state={task.id === selectedTaskId ? "selected" : "default"}
            onOpen={() => onOpenTask(task.id)}
            onStatusChange={(s) => changeStatus(task.id, s)}
            statusDisabled={savingId === task.id}
          />
        );
      })}
    </div>
  );

  const grouped = stages.length > 0 && !stageId;

  return (
    <section aria-label="Tareas" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <label htmlFor="task-status-filter" className="text-small text-secondary">
          Filtrar por estado
        </label>
        <div className="w-48">
          <Select
            id="task-status-filter"
            value={status}
            onChange={(e) => {
              setState({ kind: "loading" });
              setStatus(e.target.value as ProjectStatus | "");
            }}
          >
            <option value="">Todos los estados</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {statusError && <Alert>{statusError}</Alert>}
      {state.kind === "loading" && <Loading>Cargando tareas…</Loading>}
      {state.kind === "error" && <LoadError message={state.message} />}

      {state.kind === "loaded" && grouped &&
        stages.map((stage) => {
          const stageTasks = state.tasks.filter((t) => t.stageId === stage.id);
          const expanded = !collapsed.includes(stage.id);
          return (
            <div key={stage.id} className="flex flex-col gap-4">
              <StageHeader
                name={stage.name}
                status={stage.status}
                meta={stageDetails(stage).join(" · ")}
                href={`/projects/${projectId}/stages/${stage.id}`}
                expanded={expanded}
                onToggle={() => toggle(stage.id)}
                onAddTask={() => onAddTask(stage.id)}
              />
              {expanded &&
                (stageTasks.length > 0 ? (
                  postIts(stageTasks)
                ) : (
                  <p className="text-small text-secondary">Sin tareas en esta etapa.</p>
                ))}
            </div>
          );
        })}

      {state.kind === "loaded" && !grouped &&
        (state.tasks.length > 0 ? (
          postIts(state.tasks)
        ) : status ? (
          <p className="text-small text-secondary">No hay tareas con ese estado.</p>
        ) : (
          <EmptyState
            title="Todavía no hay tareas."
            action={
              <Button variant="secondary" onClick={() => onAddTask(stageId)}>
                Crear una tarea
              </Button>
            }
          />
        ))}
    </section>
  );
}
