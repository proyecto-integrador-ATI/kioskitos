"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AddToAgendaModal, type AgendaStart } from "../../components/AddToAgendaModal";
import { AppShell } from "../../components/AppShell";
import { ButtonLink, Button } from "../../components/Button";
import { EventSummary, TaskBlockSummary } from "../../components/CalendarItemSummary";
import { CalendarMonthGrid } from "../../components/CalendarMonthGrid";
import { CalendarWeekGrid } from "../../components/CalendarWeekGrid";
import { EmptyState, LoadError, Loading } from "../../components/Feedback";
import { Icon } from "../../components/Icon";
import { PageHeader } from "../../components/PageHeader";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TaskPanel } from "../../components/TaskPanel";
import { UpcomingTaskItem } from "../../components/UpcomingTaskItem";
import { getToken } from "../../services/auth";
import {
  dayKey,
  periodLabel,
  shiftAnchor,
  startOfDay,
  toCalendarItems,
  visibleRange,
  type CalendarItem,
  type CalendarView,
} from "../../services/calendar";
import { listEvents, type CalendarEvent } from "../../services/events";
import { listPlannedTasks, listUnplannedTasks, type UserTask } from "../../services/tasks";

const noSubscribe = () => () => {};

/** The API caps a page of events at 500; a month view never gets close. */
const EVENTS_LIMIT = 500;

type OpenTask = { projectId: string; taskId: string; context: string };

/** What the summary modal shows: a task's planning block or an event, selected on the calendar. */
type Summary = { kind: "task"; task: UserTask } | { kind: "event"; event: CalendarEvent };

/**
 * Each result remembers the request it answers. When the period changes, the old result no
 * longer matches and the page shows "loading" without resetting state inside an effect.
 */
type Loaded<T> = { key: string } & ({ kind: "loaded"; data: T } | { kind: "error" });

/** The panel's subtitle: "Luna Café · Identidad visual". */
const taskContext = (task: UserTask) => `${task.clientName} · ${task.projectName}`;

const TITLE = "Planificación";
const SUBTITLE = "Organizá tus tareas y eventos en un solo lugar.";

/** "Planificación": the user's planned tasks and events in a week or month calendar, plus the tasks to plan. */
export default function PlanningPage() {
  const router = useRouter();
  // The token lives in localStorage, so it is only known in the browser. The calendar also
  // depends on the current date, which Next does not allow while prerendering: both are
  // resolved on the client only.
  const signedIn = useSyncExternalStore(noSubscribe, () => getToken() !== null, () => false);

  useEffect(() => {
    if (!getToken()) router.replace("/login");
  }, [router]);

  if (!signedIn) {
    return (
      <AppShell active="Planificación">
        <PageHeader title={TITLE} subtitle={SUBTITLE} />
        <Loading />
      </AppShell>
    );
  }
  return <PlanningView />;
}

function PlanningView() {
  const [view, setView] = useState<CalendarView>("week");
  const [anchor, setAnchor] = useState(() => new Date());
  const [now, setNow] = useState(() => new Date());
  const [openTask, setOpenTask] = useState<OpenTask | null>(null);
  const [agenda, setAgenda] = useState<AgendaStart | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);

  // "attempt" counters are part of the request key, so "Reintentar" shows "loading" again.
  // "refresh" counters reload quietly after a change made here (the old data stays visible).
  const [calendarAttempt, setCalendarAttempt] = useState(0);
  const [calendarRefresh, setCalendarRefresh] = useState(0);
  const [upcomingAttempt, setUpcomingAttempt] = useState(0);
  const [upcomingRefresh, setUpcomingRefresh] = useState(0);
  const [panelRefresh, setPanelRefresh] = useState(0);
  const [calendar, setCalendar] = useState<Loaded<CalendarItem[]> | null>(null);
  const [upcoming, setUpcoming] = useState<Loaded<UserTask[]> | null>(null);

  const range = visibleRange(view, anchor);
  const rangeStart = range.start.getTime();
  const rangeEnd = range.end.getTime();
  const calendarKey = `${rangeStart}-${rangeEnd}-${calendarAttempt}`;
  const upcomingKey = String(upcomingAttempt);

  // With cacheComponents the page is hidden, not unmounted: close the panel and modals when leaving.
  useLayoutEffect(
    () => () => {
      setOpenTask(null);
      setAgenda(null);
      setSummary(null);
    },
    [],
  );

  // Moves the "now" line; the effect also re-runs every time the hidden page becomes visible.
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let current = true;
    const from = new Date(rangeStart);
    const to = new Date(rangeEnd);
    Promise.all([
      listPlannedTasks(from, to),
      listEvents({ from: from.toISOString(), to: to.toISOString(), limit: EVENTS_LIMIT }),
    ])
      .then(([tasks, events]) => {
        if (current) setCalendar({ key: calendarKey, kind: "loaded", data: toCalendarItems(tasks, events) });
      })
      .catch(() => current && setCalendar({ key: calendarKey, kind: "error" }));
    return () => {
      current = false;
    };
  }, [rangeStart, rangeEnd, calendarKey, calendarRefresh]);

  useEffect(() => {
    let current = true;
    // From the start of the local day: a task planned only on past days is to plan again.
    listUnplannedTasks(startOfDay(new Date()))
      .then((tasks) => current && setUpcoming({ key: upcomingKey, kind: "loaded", data: tasks }))
      .catch(() => current && setUpcoming({ key: upcomingKey, kind: "error" }));
    return () => {
      current = false;
    };
  }, [upcomingKey, upcomingRefresh]);

  /** A task or one of its blocks changed: it may move between the calendar and the list. */
  function reloadTasks() {
    setCalendarRefresh((n) => n + 1);
    setUpcomingRefresh((n) => n + 1);
  }

  /** A block changed outside the panel: the open task may be the one it belongs to. */
  function reloadTasksAndPanel() {
    reloadTasks();
    setPanelRefresh((n) => n + 1);
  }

  const openUserTask = (task: UserTask) =>
    setOpenTask({ projectId: task.projectId, taskId: task.id, context: taskContext(task) });

  const calendarState = calendar?.key === calendarKey ? calendar : null;
  const upcomingState = upcoming?.key === upcomingKey ? upcoming : null;

  /** A task dragged from "Tareas por planificar": opens the planning form at that day and time. */
  function dropTask(taskKey: string, day: Date, startMinutes: number | null) {
    const tasks = upcomingState?.kind === "loaded" ? upcomingState.data : [];
    const task = tasks.find((t) => `${t.projectId}:${t.id}` === taskKey);
    setAgenda({ kind: "task", slot: { date: dayKey(day), startMinutes }, task });
  }

  const selectSlot = (day: Date, startMinutes: number | null) =>
    setAgenda({ kind: "event", slot: { date: dayKey(day), startMinutes } });
  const items = calendarState?.kind === "loaded" ? calendarState.data : [];
  const unit = view === "week" ? "Semana" : "Mes";

  return (
    <AppShell
      active="Planificación"
      panel={
        openTask && (
          <TaskPanel
            projectId={openTask.projectId}
            taskId={openTask.taskId}
            context={openTask.context}
            onClose={() => setOpenTask(null)}
            onDeleted={() => {
              setOpenTask(null);
              reloadTasks();
            }}
            onStatusChanged={reloadTasks}
            onPlanningChanged={reloadTasks}
            refreshKey={panelRefresh}
          />
        )
      }
    >
      <PageHeader
        title={TITLE}
        subtitle={SUBTITLE}
        actions={
          <Button icon="plus" onClick={() => setAgenda({ kind: "event" })}>
            Agregar
          </Button>
        }
      />

      <div className="-mt-2 flex flex-wrap items-center gap-3">
        <SegmentedControl
          label="Vista"
          value="calendar"
          onChange={() => {}}
          // The board arrives with KSK-51.
          options={[
            { value: "calendar", label: "Calendario" },
            { value: "board", label: "Tablero", disabled: true },
          ]}
        />
        <div className="flex flex-wrap items-center gap-3 lg:ml-auto">
          <div className="flex items-center gap-2">
            <RoundButton label={`${unit} anterior`} onClick={() => setAnchor((a) => shiftAnchor(view, a, -1))}>
              <Icon name="chevron-left" />
            </RoundButton>
            <RoundButton label={`${unit} siguiente`} onClick={() => setAnchor((a) => shiftAnchor(view, a, 1))}>
              <Icon name="chevron-right" />
            </RoundButton>
            <h2 aria-live="polite" className="text-small-strong whitespace-nowrap text-green">
              {periodLabel(view, anchor)}
            </h2>
          </div>
          <Button variant="secondary" onClick={() => setAnchor(new Date())}>
            Hoy
          </Button>
          <SegmentedControl
            label="Período"
            value={view}
            onChange={setView}
            options={[
              { value: "week", label: "Semana" },
              { value: "month", label: "Mes" },
            ]}
          />
        </div>
      </div>

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <section aria-label="Calendario" className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="relative" aria-busy={calendarState === null}>
            {view === "week" ? (
              <CalendarWeekGrid
                days={range.days}
                items={items}
                now={now}
                onOpenTask={(task) => setSummary({ kind: "task", task })}
                onOpenEvent={(event) => setSummary({ kind: "event", event })}
                onSelectSlot={selectSlot}
                onDropTask={dropTask}
              />
            ) : (
              <CalendarMonthGrid
                days={range.days}
                month={anchor}
                items={items}
                now={now}
                onOpenTask={(task) => setSummary({ kind: "task", task })}
                onOpenEvent={(event) => setSummary({ kind: "event", event })}
                onSelectDay={(day) => selectSlot(day, null)}
                onDropTask={(taskKey, day) => dropTask(taskKey, day, null)}
                onShowDay={(day) => {
                  setView("week");
                  setAnchor(day);
                }}
              />
            )}
            {calendarState === null && (
              <Overlay>
                <Loading />
              </Overlay>
            )}
            {calendarState?.kind === "error" && (
              <Overlay>
                <LoadError
                  message="No pudimos cargar tu planificación. Revisá tu conexión y probá de nuevo."
                  onRetry={() => setCalendarAttempt((n) => n + 1)}
                />
              </Overlay>
            )}
            {calendarState?.kind === "loaded" && items.length === 0 && (
              <Overlay passThrough>
                <p className="text-small-strong text-green">
                  No tenés tareas ni eventos {view === "week" ? "esta semana" : "este mes"}
                </p>
                <p className="text-small text-secondary">
                  Arrastrá una tarea de “Tareas por planificar” o tocá «Agregar».
                </p>
              </Overlay>
            )}
          </div>
          <Legend />
        </section>

        <section aria-labelledby="upcoming-title" className="flex flex-col gap-3 xl:w-[280px] xl:shrink-0">
          <h2 id="upcoming-title" className="text-special-header text-green">
            Tareas por planificar
          </h2>
          <p className="text-caption text-secondary">
            Tareas pendientes sin nada planificado de hoy en adelante, por prioridad y entrega. Arrastrá una al calendario o
            tocá «Planificar».
          </p>
          {upcomingState === null && (
            <>
              <ul aria-hidden="true" className="flex flex-col gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <li key={i} className="h-[60px] rounded-[10px] border border-line bg-ash" />
                ))}
              </ul>
              <Loading />
            </>
          )}
          {upcomingState?.kind === "error" && (
            <LoadError
              message="No pudimos cargar tus tareas por planificar. Probá de nuevo."
              onRetry={() => setUpcomingAttempt((n) => n + 1)}
            />
          )}
          {upcomingState?.kind === "loaded" &&
            (upcomingState.data.length === 0 ? (
              <EmptyState
                title="No tenés tareas por planificar"
                description="Las tareas nuevas de tus proyectos van a aparecer acá."
                action={
                  <ButtonLink variant="secondary" href="/projects">
                    Ver proyectos
                  </ButtonLink>
                }
              />
            ) : (
              <ul className="flex flex-col gap-3">
                {upcomingState.data.map((task) => (
                  <li key={task.id}>
                    <UpcomingTaskItem
                      task={task}
                      onOpen={() => openUserTask(task)}
                      onPlan={() => setAgenda({ kind: "task", task })}
                    />
                  </li>
                ))}
              </ul>
            ))}
        </section>
      </div>

      {agenda && (
        <AddToAgendaModal
          start={agenda}
          onClose={() => setAgenda(null)}
          onEventSaved={() => setCalendarRefresh((n) => n + 1)}
          onPlanned={reloadTasksAndPanel}
          onGone={reloadTasksAndPanel}
        />
      )}
      {summary?.kind === "task" && (
        <TaskBlockSummary
          task={summary.task}
          onClose={() => setSummary(null)}
          onOpenTask={() => {
            setSummary(null);
            openUserTask(summary.task);
          }}
          onChanged={reloadTasksAndPanel}
        />
      )}
      {summary?.kind === "event" && (
        <EventSummary
          event={summary.event}
          onClose={() => setSummary(null)}
          onChanged={() => setCalendarRefresh((n) => n + 1)}
        />
      )}
    </AppShell>
  );
}

/** Round 40 px icon button of the period navigation. */
function RoundButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-10 items-center justify-center rounded-full border border-line-strong bg-white hover:bg-selected"
    >
      {children}
    </button>
  );
}

/**
 * Message box centered over the calendar: loading, error or empty. With `passThrough` the pointer
 * reaches the grid below, so a task can also be dropped on the message.
 */
function Overlay({ passThrough = false, children }: { passThrough?: boolean; children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
      <div
        className={`${passThrough ? "" : "pointer-events-auto"} flex w-full max-w-[360px] flex-col items-center gap-2 rounded-[10px] border border-dashed border-line bg-white p-6 text-center [&_[role=alert]]:items-center`}
      >
        {children}
      </div>
    </div>
  );
}

/** "Referencias" below the calendar: how a task and an event look. */
function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-4 text-caption text-secondary">
      <span className="flex h-6 items-center overflow-hidden rounded-md border border-line-strong bg-white pr-2 text-caption-strong text-green shadow-[0_1px_2px_0_rgba(38,102,82,0.12)]">
        <span aria-hidden="true" className="mr-2 h-full w-1 bg-yellow" />
        Tarea de Kioskitos
      </span>
      <span className="flex h-6 items-center gap-1 rounded-md border border-dashed border-blue bg-ash px-2 text-caption-strong text-green">
        <Icon name="calendar" size={12} />
        Evento de Google Calendar
      </span>
      <span>Hacé clic en una tarea o un evento para ver su resumen, o en un hueco para agregar algo.</span>
    </div>
  );
}
