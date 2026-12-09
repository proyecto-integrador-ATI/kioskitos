"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ApiError } from "../services/apiError";
import { formatLongDate } from "../services/dates";
import { getProject, type Project, type ProjectStatus } from "../services/projects";
import { changeTaskStatus, formatHours, getTask, type ProjectTask } from "../services/tasks";
import { ButtonLink } from "./Button";
import { Alert, LoadError, Loading } from "./Feedback";
import { Icon } from "./Icon";
import { StatusBadge } from "./StatusBadge";
import { TagList } from "./Tag";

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
};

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
}: TaskDetailsProps) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    // The project gives the stage name; the task only carries the stage id.
    Promise.all([getProject(projectId), getTask(projectId, taskId)])
      .then(([project, task]) => {
        if (!current) return;
        setState({ kind: "loaded", project, task });
        onLoaded?.(project, task);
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
  }, [projectId, taskId]);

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

      <div className="flex gap-2">
        <ButtonLink variant="secondary" href={`/projects/${project.id}/tasks/${task.id}/edit`}>
          Editar tarea
        </ButtonLink>
      </div>
    </div>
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

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Below md the panel is fixed over the whole page (see the classes of the aside).
const PANEL_SIDE_BY_SIDE = "(min-width: 48rem)";

/** Figma "TaskPanel": the task opens at the right while the list stays visible. */
export function TaskPanel({ onClose, ...props }: TaskPanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  // Move focus into the panel each time a task opens, so Escape reaches it and, on mobile, the
  // focused post-it is not left hidden behind it. Remember who opened it to go back on close.
  useEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && !panelRef.current?.contains(active)) openerRef.current = active;
    panelRef.current?.focus();
  }, [props.taskId]);

  useEffect(
    () => () => {
      if (openerRef.current?.isConnected) openerRef.current.focus();
    },
    [],
  );

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === "Escape") {
      onClose();
      return;
    }
    // While the panel covers the page, Tab must not walk through the hidden controls behind it.
    if (e.key !== "Tab" || window.matchMedia?.(PANEL_SIDE_BY_SIDE).matches) return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label="Detalle de la tarea"
      onKeyDown={onKeyDown}
      className="fixed inset-y-0 right-0 z-40 w-full max-w-[400px] overflow-y-auto border-l border-line bg-cream p-6 shadow-xl focus:outline-none md:sticky md:top-0 md:h-screen md:shrink-0 md:shadow-none"
    >
      {/* Remounted per task, so a previous task never shows while the next one loads. */}
      <TaskDetails key={props.taskId} onClose={onClose} {...props} />
    </aside>
  );
}
