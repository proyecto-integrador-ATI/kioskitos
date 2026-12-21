"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { AppShell } from "../../components/AppShell";
import { EventList } from "../../components/EventList";
import { Button } from "../../components/Button";
import { Alert, LoadError, Loading } from "../../components/Feedback";
import { NewTaskModal } from "../../components/NewTaskModal";
import { PageHeader, SectionTitle } from "../../components/PageHeader";
import { ProjectCard } from "../../components/ProjectCard";
import { TaskPanel } from "../../components/TaskPanel";
import { FirstSteps } from "../../components/FirstSteps";
import { EmptyPostIt, TaskPostIt } from "../../components/TaskPostIt";
import { clearToken, getToken } from "../../services/auth";
import { listClients } from "../../services/clients";
import { dueInfo, formatTodayHeading, todayIso } from "../../services/dates";
import { listProjects, type ProjectListItem, type ProjectStatus } from "../../services/projects";
import { changeTaskStatus, isPending, listProjectTasks, type ProjectTaskSummary } from "../../services/tasks";
import { getMyProfile } from "../../services/users";

/** A pending task with the project it belongs to, for the post-its of every project. */
type PendingTask = ProjectTaskSummary & { project: ProjectListItem };

type State =
  | { kind: "loading" }
  // hasClients and hasTasks pick the current first step for accounts that are just starting.
  // hasClients is only checked when there are no projects.
  | { kind: "loaded"; projects: ProjectListItem[]; tasks: PendingTask[]; hasTasks: boolean; hasClients: boolean }
  | { kind: "error" };

type OpenTask = { projectId: string; taskId: string; context: string };

const PROJECTS_IN_PROGRESS = 3;

const isActive = (p: { status: ProjectStatus }) => p.status !== "Finished" && p.status !== "Discarded";

/** Overdue first, then by due date (tasks without one at the end). */
function byUrgency(a: PendingTask, b: PendingTask) {
  const today = todayIso();
  const overdue = (t: PendingTask) => (t.dueDate !== null && t.dueDate < today ? 0 : 1);
  if (overdue(a) !== overdue(b)) return overdue(a) - overdue(b);
  if (a.dueDate !== b.dueDate) {
    if (a.dueDate === null) return 1;
    if (b.dueDate === null) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  }
  return a.createdAt < b.createdAt ? -1 : 1;
}

/**
 * Loads the pending tasks of every active project, and whether those projects have any task at
 * all (finished ones included). The API has no endpoint for all the user's tasks yet, so they are
 * requested project by project, in parallel.
 */
async function loadPendingTasks(projects: ProjectListItem[]): Promise<{ tasks: PendingTask[]; hasTasks: boolean }> {
  const perProject = await Promise.all(projects.filter(isActive).map((project) => listProjectTasks(project.id)));
  const active = projects.filter(isActive);
  const tasks = perProject
    .flatMap((list, i) => list.filter(isPending).map((task) => ({ ...task, project: active[i] })))
    .sort(byUrgency);
  return { tasks, hasTasks: perProject.some((list) => list.length > 0) };
}

export default function HomePage() {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [openTask, setOpenTask] = useState<OpenTask | null>(null);
  const [creating, setCreating] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // With cacheComponents the page is hidden, not unmounted: close the panel and the modal.
  useLayoutEffect(
    () => () => {
      setOpenTask(null);
      setCreating(false);
    },
    [],
  );

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    getMyProfile()
      .then(() => setSignedIn(true))
      .catch(() => {
        clearToken(); // expired or invalid token
        router.replace("/login");
      });
  }, [router]);

  // Runs again every time the hidden page becomes visible, and after changes made here.
  useEffect(() => {
    if (!signedIn) return;
    let current = true;
    listProjects()
      .then(async (projects) => {
        // Without projects, the first steps start at registering a client or at creating a project.
        // If that check fails, assume there are clients and suggest creating a project.
        const [{ tasks, hasTasks }, hasClients] = await Promise.all([
          loadPendingTasks(projects),
          projects.length > 0 ||
            listClients()
              .then((clients) => clients.length > 0)
              .catch(() => true),
        ]);
        if (current) setState({ kind: "loaded", projects, tasks, hasTasks, hasClients });
      })
      .catch(() => current && setState({ kind: "error" }));
    return () => {
      current = false;
    };
  }, [signedIn, reloadKey]);

  async function changeStatus(task: PendingTask, status: ProjectStatus) {
    setStatusError(null);
    try {
      await changeTaskStatus(task.project.id, task.id, status);
      setState((prev) =>
        prev.kind === "loaded"
          ? { ...prev, tasks: prev.tasks.map((t) => (t.id === task.id ? { ...t, status } : t)) }
          : prev,
      );
    } catch {
      setStatusError("No pudimos cambiar el estado. Probá de nuevo.");
    }
  }

  if (!signedIn) {
    return (
      <main className="flex min-h-screen flex-1 items-center justify-center bg-cream">
        <Loading />
      </main>
    );
  }

  const activeProjects = state.kind === "loaded" ? state.projects.filter(isActive) : [];
  const inProgress = state.kind === "loaded" ? state.projects.filter((p) => p.status === "InProgress") : [];
  const firstTaskMissing = state.kind === "loaded" && !state.hasTasks && activeProjects.length > 0;

  return (
    <AppShell
      active="Hoy"
      panel={
        openTask && (
          <TaskPanel
            projectId={openTask.projectId}
            taskId={openTask.taskId}
            context={openTask.context}
            onClose={() => setOpenTask(null)}
            onDeleted={() => {
              setOpenTask(null);
              setReloadKey((k) => k + 1);
            }}
            onStatusChanged={() => setReloadKey((k) => k + 1)}
          />
        )
      }
    >
      <PageHeader
        title="Hoy"
        subtitle={formatTodayHeading()}
        actions={
          activeProjects.length > 0 && (
            <Button icon="plus" onClick={() => setCreating(true)}>
              Nueva tarea
            </Button>
          )
        }
      />

      {/* Only shown when something is scheduled for today: multi-day events that span it count too. */}
      <section aria-labelledby="today-events-title" className="flex max-w-[720px] flex-col gap-4 empty:hidden">
        <EventList
          range="today"
          heading={<SectionTitle id="today-events-title">Eventos de hoy</SectionTitle>}
        />
      </section>

      {state.kind === "loading" && <Loading />}
      {state.kind === "error" && (
        <LoadError
          message="No pudimos cargar tus tareas."
          onRetry={() => {
            setState({ kind: "loading" });
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {/* Without projects there are no tasks nor projects to show: guide the first steps instead. */}
      {state.kind === "loaded" && state.projects.length === 0 && <FirstSteps current={state.hasClients ? 2 : 1} />}

      {state.kind === "loaded" && state.projects.length > 0 && (
        <>
          {/* Until the first task exists, the last first step takes the place of the task post-its. */}
          {firstTaskMissing ? (
            <FirstSteps current={3} onCreateTask={() => setCreating(true)} />
          ) : (
            <section aria-labelledby="pending-title" className="flex flex-col gap-4">
              <SectionTitle id="pending-title">Tareas sin finalizar</SectionTitle>
              {statusError && <Alert>{statusError}</Alert>}
              <div className="flex flex-wrap gap-x-14 gap-y-6 p-1">
                {state.tasks.length > 0 ? (
                  state.tasks.map((task, i) => {
                    const due = dueInfo(task.dueDate);
                    const context = `${task.project.clientName} · ${task.project.name}`;
                    return (
                      <TaskPostIt
                        key={task.id}
                        index={i}
                        name={task.name}
                        context={context}
                        due={due.label}
                        overdue={due.overdue}
                        status={task.status}
                        priority={task.priority}
                        state={openTask?.taskId === task.id ? "selected" : "default"}
                        onOpen={() => setOpenTask({ projectId: task.project.id, taskId: task.id, context })}
                        onStatusChange={(status) => changeStatus(task, status)}
                      />
                    );
                  })
                ) : activeProjects.length > 0 ? (
                  <EmptyPostIt
                    title="No tenés tareas pendientes"
                    description="Creá una tarea para empezar a organizar tu trabajo."
                    actionLabel="Crear tarea"
                    onAction={() => setCreating(true)}
                  />
                ) : (
                  <EmptyPostIt
                    title="No tenés proyectos activos"
                    description="Creá un proyecto para empezar a organizar tu trabajo."
                    actionLabel="Crear proyecto"
                    onAction={() => router.push("/projects/new")}
                  />
                )}
              </div>
            </section>
          )}

          <section aria-labelledby="in-progress-title" className="flex flex-col gap-4">
            <SectionTitle
              id="in-progress-title"
              action={
                <Link href="/projects" className="text-small-strong text-green hover:underline">
                  Ver todos
                </Link>
              }
            >
              Proyectos en curso
            </SectionTitle>
            {inProgress.length > 0 ? (
              <div className="flex flex-col gap-4 sm:flex-row">
                {inProgress.slice(0, PROJECTS_IN_PROGRESS).map((p) => (
                  <ProjectCard
                    key={p.id}
                    href={`/projects/${p.id}?from=projects`}
                    name={p.name}
                    client={p.clientName}
                    status={p.status}
                    dueDate={p.dueDate}
                  />
                ))}
                {/* Keeps the cards at a third of the row when there are fewer than three. */}
                {Array.from(
                  { length: PROJECTS_IN_PROGRESS - Math.min(inProgress.length, PROJECTS_IN_PROGRESS) },
                  (_, i) => (
                    <div key={i} aria-hidden="true" className="hidden flex-1 sm:block" />
                  ),
                )}
              </div>
            ) : (
              <p className="text-small text-secondary">No tenés proyectos en curso.</p>
            )}
          </section>
        </>
      )}

      {creating && (
        <NewTaskModal
          projects={activeProjects.map((p) => ({ id: p.id, name: p.name, clientName: p.clientName }))}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
    </AppShell>
  );
}
