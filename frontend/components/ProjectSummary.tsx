"use client";

import Link from "next/link";
import { useEffect, useId, useState, type ReactNode } from "react";
import { ApiError } from "../services/apiError";
import { daysBetween, formatLongDate, formatShortDate, todayIso } from "../services/dates";
import { fromEventDates, listEvents, type CalendarEvent } from "../services/events";
import {
  getProjectProgress,
  type ProjectProgress,
  type StageProgress,
  type UpcomingTask,
} from "../services/projectProgress";
import type { Project } from "../services/projects";
import { SESSION_EXPIRED_MESSAGE } from "../services/session";
import { Button } from "./Button";
import { EmptyState, LoadError, Loading } from "./Feedback";
import { Icon } from "./Icon";
import { SectionTitle } from "./PageHeader";
import { StatusBadge } from "./StatusBadge";
import { TagList } from "./Tag";

const UPCOMING_EVENTS_LIMIT = 5;

type ProgressState =
  | { kind: "loading" }
  | { kind: "loaded"; progress: ProjectProgress }
  | { kind: "error"; message: string };

type EventsState = { kind: "loading" } | { kind: "loaded"; events: CalendarEvent[] } | { kind: "error" };

type ProjectSummaryProps = {
  project: Project;
  clientName: string | null;
  /** Opens a task in the TaskPanel. */
  onOpenTask: (taskId: string) => void;
  onCreateTask: () => void;
  /** Changing them reloads the progress or the events, e.g. after creating a task or an event. */
  reloadKey?: number;
  eventsKey?: number;
};

/** "Resumen" tab: how the project is going (Figma "Proyecto · Resumen"). */
export function ProjectSummary({
  project,
  clientName,
  onOpenTask,
  onCreateTask,
  reloadKey = 0,
  eventsKey = 0,
}: ProjectSummaryProps) {
  const projectId = project.id;
  const [state, setState] = useState<ProgressState>({ kind: "loading" });
  const [eventsState, setEventsState] = useState<EventsState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [eventsAttempt, setEventsAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    getProjectProgress(projectId)
      .then((progress) => current && setState({ kind: "loaded", progress }))
      .catch((e) => current && setState({ kind: "error", message: progressErrorMessage(e) }));
    return () => {
      current = false;
    };
  }, [projectId, reloadKey, attempt]);

  // Optional data: if it fails, only its card shows the error.
  useEffect(() => {
    let current = true;
    listEvents({
      from: new Date().toISOString(),
      link: { type: "Project", id: projectId },
      limit: UPCOMING_EVENTS_LIMIT,
    })
      .then((events) => current && setEventsState({ kind: "loaded", events }))
      .catch(() => current && setEventsState({ kind: "error" }));
    return () => {
      current = false;
    };
  }, [projectId, eventsKey, eventsAttempt]);

  if (state.kind === "loading") return <SummarySkeleton />;

  if (state.kind === "error") {
    return (
      <LoadError
        message={state.message}
        onRetry={() => {
          setState({ kind: "loading" });
          setAttempt((n) => n + 1);
        }}
      />
    );
  }

  const { tasks, stages, upcomingTasks } = state.progress;
  const upcomingTasksCard = (
    <UpcomingTasksCard tasks={upcomingTasks} projectName={project.name} onOpenTask={onOpenTask} />
  );
  const upcomingEventsCard = (
    <UpcomingEventsCard
      state={eventsState}
      onRetry={() => {
        setEventsState({ kind: "loading" });
        setEventsAttempt((n) => n + 1);
      }}
    />
  );

  // Container queries: the width also depends on whether the task panel is open.
  return (
    <div className="@container">
      <div className="flex flex-col gap-6">
        <div className="grid items-start gap-6 @3xl:grid-cols-3">
          <TaskProgressCard tasks={tasks} onCreateTask={onCreateTask} />
          <ProjectDataCard project={project} clientName={clientName} />
        </div>

        {stages.length > 0 ? (
          <div className="grid items-start gap-6 @3xl:grid-cols-3">
            <StagesCard projectId={projectId} stages={stages} />
            <div className="flex min-w-0 flex-col gap-6">
              {upcomingTasksCard}
              {upcomingEventsCard}
            </div>
          </div>
        ) : (
          <div className="grid items-start gap-6 @3xl:grid-cols-2">
            {upcomingTasksCard}
            {upcomingEventsCard}
          </div>
        )}

        <div className="grid gap-6 @xl:grid-cols-3">
          <EmptyMetricCard title="Cobros" description="Todavía no registraste cobros" />
          <EmptyMetricCard title="Tiempo registrado" description="Todavía no registraste tiempo" />
          <EmptyMetricCard title="Presupuesto" description="Todavía no cargaste un presupuesto" />
        </div>
      </div>
    </div>
  );
}

function progressErrorMessage(err: unknown) {
  if (err instanceof ApiError && err.status === 401) return SESSION_EXPIRED_MESSAGE;
  if (err instanceof ApiError && err.status === 404) return "El proyecto no existe.";
  return "No pudimos cargar el resumen del proyecto. Revisá tu conexión y probá de nuevo.";
}

function Card({ title, className = "", children }: { title: string; className?: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={`flex min-w-0 flex-col gap-4 rounded-[10px] border border-line bg-white p-5 ${className}`}
    >
      <SectionTitle id={titleId}>{title}</SectionTitle>
      {children}
    </section>
  );
}

function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="h-2 w-full overflow-hidden rounded-full bg-ash"
    >
      <div className="h-full bg-green" style={{ width: `${value}%` }} />
    </div>
  );
}

const finishedOf = (finished: number, total: number) => `${finished} de ${total} ${total === 1 ? "tarea" : "tareas"}`;

function TaskProgressCard({ tasks, onCreateTask }: { tasks: ProjectProgress["tasks"]; onCreateTask: () => void }) {
  const discarded = tasks.byStatus.find((s) => s.status === "Discarded")?.count ?? 0;

  if (tasks.total + discarded === 0) {
    return (
      <Card title="Avance de tareas" className="@3xl:col-span-2">
        <EmptyState
          title="Este proyecto todavía no tiene tareas"
          description="Creá la primera tarea para ver el avance acá."
          action={
            <Button variant="secondary" onClick={onCreateTask}>
              Crear tarea
            </Button>
          }
        />
      </Card>
    );
  }

  const detail = [
    `${finishedOf(tasks.finished, tasks.total)} ${tasks.total === 1 ? "finalizada" : "finalizadas"}`,
    discarded === 1 && "la descartada no cuenta",
    discarded > 1 && `las ${discarded} descartadas no cuentan`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Card title="Avance de tareas" className="@3xl:col-span-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-header2 text-green">{tasks.percentage} %</p>
        <p className="text-small text-secondary">{detail}</p>
      </div>
      <ProgressBar value={tasks.percentage} label="Avance de tareas" />
      <ul aria-label="Tareas por estado" className="grid grid-cols-2 gap-3 @xl:grid-cols-4">
        {tasks.byStatus.map(({ status, count }) => (
          <li key={status} className="flex items-center gap-2">
            <StatusBadge status={status} />
            <span className="text-caption text-green">{count}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ProjectDataCard({ project, clientName }: { project: Project; clientName: string | null }) {
  const rows: [string, ReactNode][] = [
    ["Cliente", clientName ?? "—"],
    ["Estado", <StatusBadge key="status" status={project.status} />],
    ["Inicio", formatLongDate(todayIso(new Date(project.createdAt)))],
    ["Entrega", project.dueDate ? formatLongDate(project.dueDate) : "Sin fecha"],
    ["Etiquetas", project.tags.length > 0 ? <TagList key="tags" tags={project.tags} /> : "Sin etiquetas"],
  ];

  return (
    <Card title="Datos del proyecto">
      <dl className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-x-6 gap-y-3 text-small">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-secondary">{label}</dt>
            <dd className="break-words text-green">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function StagesCard({ projectId, stages }: { projectId: string; stages: StageProgress[] }) {
  return (
    <Card title="Avance por etapa" className="@3xl:col-span-2">
      <ul className="flex flex-col gap-6">
        {stages.map((stage) => (
          <li key={stage.id} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/projects/${projectId}/stages/${stage.id}`}
                className="min-w-0 text-small-strong break-words text-green hover:underline"
              >
                {stage.name}
              </Link>
              <StatusBadge status={stage.status} />
              <span className="ml-auto text-caption text-secondary">
                {finishedOf(stage.finished, stage.total)} · {stage.percentage} %
              </span>
            </div>
            <ProgressBar value={stage.percentage} label={`Avance de ${stage.name}`} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Row of the upcoming lists: a date box, a name that opens the detail and a caption. */
function DateRow({ top, bottom, overdue, children }: { top: string; bottom: string; overdue?: boolean; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <div className="flex w-[72px] shrink-0 flex-col items-center rounded-md bg-ash px-1 py-2 text-center">
        <span className="flex items-center gap-1 text-caption-strong text-green">
          {overdue && <Icon name="alert" size={14} />}
          {top}
        </span>
        <span className={overdue ? "text-caption-strong text-green" : "text-caption text-secondary"}>{bottom}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-start">{children}</div>
    </li>
  );
}

const rowTitle = "max-w-full truncate text-left text-small-strong text-green hover:underline";

function dueLabel(days: number) {
  if (days < 0) return "Vencida";
  if (days === 0) return "Hoy";
  if (days === 1) return "Mañana";
  return `En ${days} días`;
}

function UpcomingTasksCard({
  tasks,
  projectName,
  onOpenTask,
}: {
  tasks: UpcomingTask[];
  projectName: string;
  onOpenTask: (taskId: string) => void;
}) {
  const today = todayIso();
  return (
    <Card title="Próximos vencimientos">
      {tasks.length === 0 ? (
        <p className="text-small text-secondary">No hay vencimientos próximos.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {tasks.map((task) => {
            const days = daysBetween(today, task.dueDate);
            return (
              <DateRow key={task.id} top={formatShortDate(task.dueDate)} bottom={dueLabel(days)} overdue={days < 0}>
                <button type="button" onClick={() => onOpenTask(task.id)} className={rowTitle}>
                  {task.name}
                </button>
                <p className="max-w-full truncate text-caption text-secondary">{task.stageName ?? projectName}</p>
              </DateRow>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function UpcomingEventsCard({ state, onRetry }: { state: EventsState; onRetry: () => void }) {
  return (
    <Card title="Próximos eventos">
      {state.kind === "loading" && <Loading>Cargando eventos…</Loading>}
      {state.kind === "error" && <LoadError message="No pudimos cargar los eventos." onRetry={onRetry} />}
      {state.kind === "loaded" && state.events.length === 0 && (
        <p className="text-small text-secondary">No hay eventos próximos vinculados a este proyecto.</p>
      )}
      {state.kind === "loaded" && state.events.length > 0 && (
        <ul className="flex flex-col gap-4">
          {state.events.map((event) => {
            const { startDate, startTime } = fromEventDates(event);
            return (
              <DateRow key={event.id} top={formatShortDate(startDate)} bottom={event.isAllDay ? "Todo el día" : startTime}>
                <Link href={`/events/${event.id}`} className={rowTitle}>
                  {event.title}
                </Link>
                <p className="max-w-full truncate text-caption text-secondary">
                  Evento · {event.syncStatus === "Synced" ? "Google Calendar" : "Pendiente de sincronizar"}
                </p>
              </DateRow>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** Data the system does not record yet. */
function EmptyMetricCard({ title, description }: { title: string; description: string }) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col items-start gap-1 rounded-[10px] border border-line bg-cream p-4"
    >
      <h2 id={titleId} className="text-caption text-secondary">
        {title}
      </h2>
      <p className="-ml-1 rounded-sm bg-yellow px-1 text-small-strong text-black">Sin registros</p>
      <p className="text-caption text-secondary">{description}</p>
    </section>
  );
}

function SummarySkeleton() {
  const block = "rounded-[10px] border border-line bg-ash";
  return (
    <div className="@container">
      <div className="flex flex-col gap-6">
        <div aria-hidden="true" className="grid gap-6 @3xl:grid-cols-3">
          <div className={`${block} h-[200px] @3xl:col-span-2`} />
          <div className={`${block} h-[200px]`} />
          <div className={`${block} h-[260px] @3xl:col-span-2`} />
          <div className={`${block} h-[260px]`} />
          <div className={`${block} h-[90px]`} />
          <div className={`${block} h-[90px]`} />
          <div className={`${block} h-[90px]`} />
        </div>
        <Loading />
      </div>
    </div>
  );
}
