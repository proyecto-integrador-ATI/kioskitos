"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { AppShell } from "../../../components/AppShell";
import { Button, ButtonLink } from "../../../components/Button";
import { EventList } from "../../../components/EventList";
import { Alert, EmptyState, LoadError, Loading, Notice } from "../../../components/Feedback";
import { NewTaskModal } from "../../../components/NewTaskModal";
import { PageHeader, SectionTitle, type Crumb } from "../../../components/PageHeader";
import { ProjectSummary } from "../../../components/ProjectSummary";
import { ProjectTabs, tabPanelId, type ProjectTab } from "../../../components/ProjectTabs";
import { StageModal } from "../../../components/StageModal";
import { StatusBadge } from "../../../components/StatusBadge";
import { TagList } from "../../../components/Tag";
import { TaskPanel } from "../../../components/TaskPanel";
import { TasksSection } from "../../../components/TasksSection";
import { ScheduleEventButton } from "../../../components/ScheduleEventButton";
import { ApiError } from "../../../services/apiError";
import { getToken } from "../../../services/auth";
import { getClient } from "../../../services/clients";
import { formatLongDate } from "../../../services/dates";
import { takeNotice } from "../../../services/notice";
import type { ProjectTask } from "../../../services/tasks";
import {
  addStage,
  changeProjectStatus,
  getProject,
  type Project,
  type ProjectStatus,
  type Stage,
  type StageInput,
} from "../../../services/projects";
import { SESSION_EXPIRED_MESSAGE } from "../../../services/session";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; project: Project }
  | { kind: "error"; message: string };

/** Task creation from the header (no stage) or from a stage header. */
type Creating = { stageId?: string } | null;

const ADD_STAGE_ERRORS: Record<string, string> = {
  project_not_found: "El proyecto ya no existe.",
  project_without_stages: "Este proyecto no se organiza en etapas.",
  stage_already_exists: "El proyecto ya tiene una etapa de ese tipo. Elegí otro.",
  invalid_data: "Revisá los datos de la etapa.",
};

const ADD_STAGE_GENERIC_ERROR = "No pudimos agregar la etapa. Probá de nuevo.";

function addStageErrorMessage(err: unknown) {
  if (!(err instanceof ApiError)) return ADD_STAGE_GENERIC_ERROR;
  const errorCode = err.problem?.errorCode;
  if (errorCode && ADD_STAGE_ERRORS[errorCode]) return ADD_STAGE_ERRORS[errorCode];
  if (err.status === 401) return SESSION_EXPIRED_MESSAGE;
  if (err.status === 400) return ADD_STAGE_ERRORS.invalid_data;
  return ADD_STAGE_GENERIC_ERROR;
}

function ProjectDetail() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  // The detail is reached from two lists; "from" says which one the breadcrumb returns to.
  const fromAllProjects = useSearchParams().get("from") === "projects";
  const [state, setState] = useState<State>({ kind: "loading" });
  const [clientName, setClientName] = useState<string | null>(null);
  const [tab, setTab] = useState<ProjectTab>("Resumen");
  const [addingStage, setAddingStage] = useState(false);
  const [creating, setCreating] = useState<Creating>(null);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [eventsKey, setEventsKey] = useState(0);
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  // One notice for the whole page: the one-shot notice left by another page, or the stage just added.
  const [notice, setNotice] = useState<string | null>(null);

  // With cacheComponents, Next hides the page with <Activity> instead of unmounting it.
  // Close the dialogs and the panel and drop the notice when the page is hidden, so coming back starts clean.
  useLayoutEffect(
    () => () => {
      setAddingStage(false);
      setCreating(null);
      setOpenTaskId(null);
      setNotice(null);
      setStatusError(null);
    },
    [],
  );

  /** Saves the stage from the dialog; returns the message to show in it when it fails. */
  async function saveStage(projectId: string, input: StageInput) {
    let stage: Stage;
    try {
      stage = await addStage(projectId, input);
    } catch (err) {
      return addStageErrorMessage(err);
    }
    onStageAdded(stage);
  }

  function onStageAdded(stage: Stage) {
    setAddingStage(false);
    setNotice(`Agregamos la etapa «${stage.name}».`);
    // The backend puts it at the end, so appending keeps the order without reloading the project.
    setState((current) =>
      current.kind === "loaded"
        ? { kind: "loaded", project: { ...current.project, stages: [...current.project.stages, stage] } }
        : current,
    );
  }

  // Only the count of the task's stage changes, so it is updated here instead of reloading the project.
  function changeTaskCount(stageId: string | null, delta: number) {
    setState((current) =>
      current.kind === "loaded"
        ? {
            kind: "loaded",
            project: {
              ...current.project,
              stages: current.project.stages.map((s) =>
                s.id === stageId ? { ...s, taskCount: s.taskCount + delta } : s,
              ),
            },
          }
        : current,
    );
  }

  function onTaskCreated(task: ProjectTask) {
    setCreating(null);
    setNotice(`Creamos la tarea «${task.name}».`);
    setReloadKey((k) => k + 1);
    changeTaskCount(task.stageId, 1);
  }

  function onTaskDeleted(task: ProjectTask) {
    setOpenTaskId(null);
    setNotice(`Eliminamos la tarea «${task.name}».`);
    setReloadKey((k) => k + 1);
    changeTaskCount(task.stageId, -1);
    // Its events stay, unlinked, so they leave the project's list.
    setEventsKey((k) => k + 1);
  }

  function startAddingStage() {
    setNotice(null);
    setAddingStage(true);
  }

  async function changeStatus(project: Project, status: ProjectStatus) {
    setSavingStatus(true);
    setStatusError(null);
    try {
      const updated = await changeProjectStatus(project.id, status);
      setState({ kind: "loaded", project: { ...project, status: updated.status, version: updated.version } });
    } catch {
      setStatusError("No pudimos cambiar el estado del proyecto. Probá de nuevo.");
    } finally {
      setSavingStatus(false);
    }
  }

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    // Strict Mode runs the effect twice: only the live run may consume the one-shot notice.
    let current = true;
    getProject(id)
      .then((project) => {
        if (!current) return;
        setState({ kind: "loaded", project });
        setNotice(takeNotice());
        // Only for the breadcrumb and the subtitle: the page works without it.
        getClient(project.clientId)
          .then((client) => current && setClientName(client.name))
          .catch(() => current && setClientName(null));
      })
      .catch((e) => {
        if (!current) return;
        setState({
          kind: "error",
          message:
            e instanceof ApiError && e.status === 404
              ? "El proyecto no existe."
              : "No pudimos cargar el proyecto.",
        });
      });
    return () => {
      current = false;
    };
  }, [id, router]);

  const rootCrumb: Crumb = fromAllProjects || state.kind !== "loaded"
    ? { label: "Proyectos", href: "/projects" }
    : { label: clientName ?? "Cliente", href: `/clients/${state.project.clientId}` };

  if (state.kind !== "loaded") {
    return (
      <AppShell active={fromAllProjects ? "Proyectos" : "Clientes"}>
        <PageHeader title="Proyecto" breadcrumb={[rootCrumb, { label: "Proyecto" }]} />
        {state.kind === "loading" ? <Loading /> : <LoadError message={state.message} />}
      </AppShell>
    );
  }

  const { project } = state;
  const subtitle = [clientName, project.dueDate && `Entrega: ${formatLongDate(project.dueDate)}`]
    .filter(Boolean)
    .join(" · ");
  const projectOption = { id: project.id, name: project.name, clientName: clientName ?? undefined };

  // A project organized in stages but without any has nowhere to put a task, so the first step is adding one.
  const stagesAndTasks =
    project.hasStages && project.stages.length === 0 ? (
      <EmptyState
        title="Todavía no hay etapas."
        description="Agregá la primera etapa para organizar las tareas del proyecto."
        action={
          <Button variant="secondary" icon="plus" onClick={startAddingStage}>
            Agregar etapa
          </Button>
        }
      />
    ) : (
      <>
        <TasksSection
          projectId={project.id}
          stages={project.stages}
          selectedTaskId={openTaskId}
          onOpenTask={setOpenTaskId}
          onAddTask={(stageId) => setCreating({ stageId })}
          reloadKey={reloadKey}
        />
        {project.hasStages && (
          <Button variant="secondary" icon="plus" className="w-fit" onClick={startAddingStage}>
            Agregar etapa
          </Button>
        )}
      </>
    );

  return (
    <AppShell
      active={fromAllProjects ? "Proyectos" : "Clientes"}
      panel={
        openTaskId && (
          <TaskPanel
            projectId={project.id}
            taskId={openTaskId}
            context={[clientName, project.name].filter(Boolean).join(" · ")}
            onClose={() => setOpenTaskId(null)}
            onDeleted={onTaskDeleted}
            onStatusChanged={() => setReloadKey((k) => k + 1)}
          />
        )
      }
    >
      <PageHeader
        title={project.name}
        breadcrumb={[rootCrumb, { label: project.name }]}
        badge={
          <StatusBadge
            editable
            status={project.status}
            label="Estado del proyecto"
            disabled={savingStatus}
            onChange={(status) => changeStatus(project, status)}
          />
        }
        subtitle={subtitle || undefined}
        actions={
          <>
            <ButtonLink
              variant="secondary"
              href={`/projects/${project.id}/edit${fromAllProjects ? "?from=projects" : ""}`}
            >
              Editar proyecto
            </ButtonLink>
            <ScheduleEventButton
              link={{ type: "Project", id: project.id }}
              dueDate={project.dueDate}
              onSaved={() => setEventsKey((k) => k + 1)}
            />
            <Button icon="plus" onClick={() => setCreating({})}>
              Nueva tarea
            </Button>
          </>
        }
      />

      {notice && <Notice>{notice}</Notice>}
      {statusError && <Alert>{statusError}</Alert>}

      <div className="flex flex-col gap-6">
        {/* The four tabs do not fit on a phone, so they scroll sideways. */}
        <div className="overflow-x-auto pb-px">
          <ProjectTabs active={tab} onChange={setTab} />
        </div>

        <div role="tabpanel" id={tabPanelId(tab)} aria-label={tab} className="flex flex-col gap-6">
          {tab === "Resumen" ? (
            <ProjectSummary
              project={project}
              clientName={clientName}
              onOpenTask={setOpenTaskId}
              onCreateTask={() => setCreating({})}
              reloadKey={reloadKey}
              eventsKey={eventsKey}
            />
          ) : tab === "Etapas y tareas" ? (
            stagesAndTasks
          ) : tab === "Eventos" ? (
            <div className="max-w-[720px]">
              <EventList
                link={{ type: "Project", id: project.id }}
                reloadKey={eventsKey}
                emptyTitle="Este proyecto no tiene eventos"
                emptyDescription="Los eventos del proyecto, de sus etapas y de sus tareas aparecen acá."
              />
            </div>
          ) : (
            <ProjectInfo project={project} />
          )}
        </div>
      </div>

      {addingStage && (
        <StageModal
          unavailableStageNames={project.stages.map((s) => s.name)}
          onSave={(input) => saveStage(project.id, input)}
          onClose={() => setAddingStage(false)}
        />
      )}

      {creating && (
        <NewTaskModal
          projects={[projectOption]}
          defaultProjectId={project.id}
          defaultStageId={creating.stageId}
          stages={project.stages}
          onClose={() => setCreating(null)}
          onCreated={onTaskCreated}
        />
      )}
    </AppShell>
  );
}

function InfoBlock({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <SectionTitle id={id}>{title}</SectionTitle>
      {children}
    </section>
  );
}

const text = (value: string | null) => (
  <p className="text-small whitespace-pre-line text-green">{value ?? "—"}</p>
);

/** "Información" tab: the general data of the project. */
function ProjectInfo({ project }: { project: Project }) {
  return (
    <div className="flex max-w-[720px] flex-col gap-6">
      <InfoBlock title="Descripción" id="info-description">
        {text(project.description)}
      </InfoBlock>
      <InfoBlock title="Objetivos" id="info-objectives">
        {text(project.objectives)}
      </InfoBlock>
      <InfoBlock title="Alcance" id="info-scope">
        {text(project.scope)}
      </InfoBlock>
      <InfoBlock title="Etiquetas" id="info-tags">
        {project.tags.length > 0 ? (
          <TagList tags={project.tags} />
        ) : (
          <p className="text-small text-secondary">Sin etiquetas</p>
        )}
      </InfoBlock>
    </div>
  );
}

export default function ProjectPage() {
  // useParams needs a Suspense boundary because cacheComponents is enabled.
  return (
    <Suspense fallback={<Loading />}>
      <ProjectDetail />
    </Suspense>
  );
}
