"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ApiError } from "../services/apiError";
import { setNotice } from "../services/notice";
import { startOfDay } from "../services/calendar";
import { formatLongDate } from "../services/dates";
import { formatEventDates } from "../services/events";
import { hasPlanningFrom, type TaskPlanning } from "../services/plannings";
import { getProject, type Project, type ProjectStatus } from "../services/projects";
import { changeTaskStatus, formatHours, getTask, isPending, type ProjectTask } from "../services/tasks";
import { Button, ButtonLink } from "./Button";
import { DeleteTaskButton } from "./DeleteTaskButton";
import { EventList } from "./EventList";
import { PlanTaskModal } from "./PlanTaskModal";
import { PriorityIndicator } from "./PriorityIndicator";
import { RemovePlanningButton } from "./RemovePlanningButton";
import { Alert, LoadError, Loading } from "./Feedback";
import { Icon } from "./Icon";
import { StatusBadge } from "./StatusBadge";
import { TagList } from "./Tag";
import { ScheduleEventButton } from "./ScheduleEventButton";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; project: Project; task: ProjectTask }
  | { kind: "error"; message: string };

type TaskDetailsProps = {
  projectId: string;
  taskId: string;
  /** Line above the name, e.g. "Luna Café · Identidad visual"; the project name by default. */
  context?: string;
  /** Shows the close icon (panel mode). */
  onClose?: () => void;
  /** Tells the list behind the panel that the status changed. */
  onStatusChanged?: (taskId: string, status: ProjectStatus) => void;
  /** The task page shows the name as its h1; the panel as an h2. */
  titleAs?: "h1" | "h2";
  /** Shown below the name, e.g. the notice left by the edit page. */
  notice?: ReactNode;
  /** Called once the task is loaded, e.g. to read that notice or build a breadcrumb. */
  onLoaded?: (project: Project, task: ProjectTask) => void;
  /** Called after deleting the task. Without it, goes back to its stage or project with a notice. */
  onDeleted?: (task: ProjectTask) => void;
  /** A planning block was added, moved or removed, e.g. to reload the calendar behind the panel. */
  onPlanningChanged?: () => void;
  /** Change it to reload the task quietly, e.g. when a block was changed from the calendar. */
  refreshKey?: number;
};

/** The planning modal of the detail: a new block, or the block to move. */
type PlanModal = { planning?: TaskPlanning };

/** Detail of a task: data, description, comments and actions (content of the Figma "TaskPanel"). */
export function TaskDetails({
  projectId,
  taskId,
  context,
  onClose,
  onStatusChanged,
  titleAs: Title = "h2",
  notice,
  onLoaded,
  onDeleted,
  onPlanningChanged,
  refreshKey = 0,
}: TaskDetailsProps) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [eventsKey, setEventsKey] = useState(0);
  // Bumped after a planning change: reloads the task (and its blocks) quietly, keeping it on screen.
  const [taskVersion, setTaskVersion] = useState(0);
  const [planModal, setPlanModal] = useState<PlanModal | null>(null);

  useEffect(() => {
    let current = true;
    // The project gives the stage name; the task only carries the stage id.
    Promise.all([getProject(projectId), getTask(projectId, taskId)])
      .then(([project, task]) => {
        if (!current) return;
        setState({ kind: "loaded", project, task });
        if (taskVersion === 0) onLoaded?.(project, task);
      })
      .catch((e) => {
        if (!current) return;
        setState({
          kind: "error",
          message: e instanceof ApiError && e.status === 404 ? "La tarea no existe." : "No pudimos cargar la tarea.",
        });
      });
    return () => {
      current = false;
    };
    // onLoaded is a one-shot hook for the first load, not a reason to reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, taskId, taskVersion, refreshKey]);

  function planningChanged() {
    setTaskVersion((v) => v + 1);
    onPlanningChanged?.();
  }

  async function changeStatus(status: ProjectStatus) {
    setSavingStatus(true);
    setStatusError(null);
    try {
      await changeTaskStatus(projectId, taskId, status);
      setState((prev) => (prev.kind === "loaded" ? { ...prev, task: { ...prev.task, status } } : prev));
      onStatusChanged?.(taskId, status);
    } catch {
      setStatusError("No pudimos cambiar el estado. Probá de nuevo.");
    } finally {
      setSavingStatus(false);
    }
  }

  const header = (text?: string) => (
    <div className="flex items-center gap-3">
      <p className="min-w-0 flex-1 text-caption text-secondary">{text}</p>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Cerrar tarea" className="rounded-md p-0.5 hover:bg-selected">
          <Icon name="close" />
        </button>
      )}
    </div>
  );

  if (state.kind === "loading") {
    return (
      <div className="flex flex-col gap-6">
        {header()}
        <Loading>Cargando tarea…</Loading>
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div className="flex flex-col gap-6">
        {header()}
        <LoadError message={state.message} />
      </div>
    );
  }

  const { project, task } = state;
  const stage = project.stages.find((s) => s.id === task.stageId);

  function handleDeleted() {
    if (onDeleted) {
      onDeleted(task);
      return;
    }
    setNotice(`Eliminamos la tarea «${task.name}».`);
    // replace, so going back does not return to the deleted task.
    router.replace(stage ? `/projects/${project.id}/stages/${stage.id}` : `/projects/${project.id}`);
  }

  return (
    <div className="flex flex-col gap-6">
      {header(context ?? project.name)}
      <Title className="text-special-header break-words text-green">{task.name}</Title>
      {notice}

      <dl className="flex flex-col gap-3 text-small">
        <DataRow label="Estado">
          <StatusBadge
            editable
            status={task.status}
            label={`Estado de ${task.name}`}
            onChange={changeStatus}
            disabled={savingStatus}
          />
        </DataRow>
        {statusError && <Alert>{statusError}</Alert>}
        <DataRow label="Prioridad">
          <PriorityIndicator priority={task.priority} />
        </DataRow>
        <DataRow label="Proyecto">{project.name}</DataRow>
        {stage && <DataRow label="Etapa">{stage.name}</DataRow>}
        <DataRow label="Entrega">{task.dueDate ? formatLongDate(task.dueDate) : "Sin fecha"}</DataRow>
        <DataRow label="Horas">{formatHours(task)}</DataRow>
        <DataRow label="Entregable">{task.hasDeliverable ? "Sí" : "No"}</DataRow>
        <DataRow label="Etiquetas">
          {task.tags.length > 0 ? <TagList tags={task.tags} /> : "Sin etiquetas"}
        </DataRow>
      </dl>

      <TextBlock title="Descripción" text={task.description} />
      <TextBlock title="Comentarios" text={task.comments} />

      <div className="flex flex-wrap gap-2">
        <ButtonLink variant="secondary" href={`/projects/${project.id}/tasks/${task.id}/edit`}>
          Editar tarea
        </ButtonLink>
        <Button variant="secondary" onClick={() => setPlanModal({})}>
          Planificar
        </Button>
        <ScheduleEventButton
          link={{ type: "Task", id: task.id, projectId: project.id }}
          dueDate={task.dueDate}
          onSaved={() => setEventsKey((k) => k + 1)}
        />
        <DeleteTaskButton projectId={project.id} taskId={task.id} taskName={task.name} onDeleted={handleDeleted} />
      </div>

      <PlanningSection
        projectId={project.id}
        taskId={task.id}
        plannings={task.plannings}
        pending={isPending(task)}
        onMove={(planning) => setPlanModal({ planning })}
        onRemoved={planningChanged}
      />

      {planModal && (
        <PlanTaskModal
          task={{ projectId: project.id, taskId: task.id, name: task.name }}
          planning={planModal.planning}
          onClose={() => setPlanModal(null)}
          onSaved={planningChanged}
          onGone={planningChanged}
        />
      )}

      <section className="flex flex-col gap-2 text-small">
        <h3 className="text-small-strong text-green">Eventos</h3>
        <EventList
          link={{ type: "Task", id: task.id }}
          reloadKey={eventsKey}
          showLink={false}
          emptyTitle="Esta tarea no tiene eventos"
        />
      </section>
    </div>
  );
}

type PlanningSectionProps = {
  projectId: string;
  taskId: string;
  plannings: TaskPlanning[];
  /** Finished and discarded tasks are never "Por planificar". */
  pending: boolean;
  onMove: (planning: TaskPlanning) => void;
  onRemoved: () => void;
};

/**
 * "Planificación": the task's blocks, past and upcoming, each with "Mover" and "Quitar". Without
 * blocks from today on, a pending task is "Por planificar" and shows up in that list of the planning screen.
 */
function PlanningSection({ projectId, taskId, plannings, pending, onMove, onRemoved }: PlanningSectionProps) {
  const today = startOfDay(new Date());
  const toPlan = pending && !hasPlanningFrom(plannings, today);

  return (
    <section aria-labelledby={`plannings-${taskId}`} className="flex flex-col gap-2 text-small">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={`plannings-${taskId}`} className="text-small-strong text-green">
          Planificación
        </h3>
        {toPlan && (
          <span className="rounded-full bg-yellow/40 px-2 py-0.5 text-caption-strong text-green">Por planificar</span>
        )}
      </div>
      {plannings.length === 0 ? (
        <p className="text-secondary">Todavía no planificaste esta tarea. Tocá «Planificar» para reservarle un momento.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {plannings.map((planning) => {
            const when = formatEventDates(planning);
            const past = new Date(planning.endsAt) <= today;
            return (
              <li key={planning.id} className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-white px-3 py-2">
                <span className={`min-w-0 flex-1 ${past ? "text-secondary" : "text-green"}`}>
                  {when}
                  {past && <span className="sr-only"> (pasado)</span>}
                </span>
                <Button variant="ghost" onClick={() => onMove(planning)} aria-label={`Mover el bloque del ${when}`}>
                  Mover
                </Button>
                <RemovePlanningButton
                  projectId={projectId}
                  taskId={taskId}
                  planningId={planning.id}
                  ariaLabel={`Quitar el bloque del ${when}`}
                  onRemoved={onRemoved}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function DataRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <dt className="w-24 shrink-0 text-secondary">{label}</dt>
      <dd className="min-w-0 text-green">{children}</dd>
    </div>
  );
}

function TextBlock({ title, text }: { title: string; text: string | null }) {
  return (
    <section className="flex flex-col gap-1 text-small">
      <h3 className="text-small-strong text-green">{title}</h3>
      <p className="whitespace-pre-line text-secondary">{text ?? "—"}</p>
    </section>
  );
}

type TaskPanelProps = Omit<TaskDetailsProps, "titleAs" | "onClose"> & { onClose: () => void };

/** Figma "TaskPanel": the task opens at the right while the list stays visible. */
export function TaskPanel({ onClose, ...props }: TaskPanelProps) {
  return (
    <aside
      aria-label="Detalle de la tarea"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="fixed inset-y-0 right-0 z-40 w-full max-w-[400px] overflow-y-auto border-l border-line bg-cream p-6 shadow-xl md:sticky md:top-0 md:h-screen md:shrink-0 md:shadow-none"
    >
      {/* Remounted per task, so a previous task never shows while the next one loads. */}
      <TaskDetails key={props.taskId} onClose={onClose} onDeleted={() => onClose()} {...props} />
    </aside>
  );
}
