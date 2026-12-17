"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useState } from "react";
import { AppShell } from "../../../../../components/AppShell";
import { Button } from "../../../../../components/Button";
import { DeleteStageButton } from "../../../../../components/DeleteStageButton";
import { EventList } from "../../../../../components/EventList";
import { LoadError, Loading, Notice } from "../../../../../components/Feedback";
import { NewTaskModal } from "../../../../../components/NewTaskModal";
import { PageHeader, SectionTitle } from "../../../../../components/PageHeader";
import { StageModal } from "../../../../../components/StageModal";
import { StatusBadge } from "../../../../../components/StatusBadge";
import { TaskPanel } from "../../../../../components/TaskPanel";
import { TasksSection } from "../../../../../components/TasksSection";
import { ScheduleEventButton } from "../../../../../components/ScheduleEventButton";
import { ApiError } from "../../../../../services/apiError";
import { getToken } from "../../../../../services/auth";
import { takeNotice } from "../../../../../services/notice";
import {
  getProject,
  stageDetails,
  toStageInput,
  updateStage,
  type Project,
  type Stage,
  type StageInput,
} from "../../../../../services/projects";
import type { ProjectTask } from "../../../../../services/tasks";
import { SESSION_EXPIRED_MESSAGE } from "../../../../../services/session";

const UPDATE_STAGE_ERRORS: Record<string, string> = {
  project_not_found: "El proyecto ya no existe.",
  stage_not_found: "La etapa ya no existe.",
  generic_stage: "Esta etapa no se puede editar.",
  stage_already_exists: "El proyecto ya tiene otra etapa de ese tipo. Elegí otro.",
  invalid_data: "Revisá los datos de la etapa.",
};

const UPDATE_STAGE_GENERIC_ERROR = "No pudimos guardar los cambios de la etapa. Probá de nuevo.";

function updateStageErrorMessage(err: unknown) {
  if (!(err instanceof ApiError)) return UPDATE_STAGE_GENERIC_ERROR;
  const errorCode = err.problem?.errorCode;
  if (errorCode && UPDATE_STAGE_ERRORS[errorCode]) return UPDATE_STAGE_ERRORS[errorCode];
  if (err.status === 401) return SESSION_EXPIRED_MESSAGE;
  if (err.status === 400) return UPDATE_STAGE_ERRORS.invalid_data;
  return UPDATE_STAGE_GENERIC_ERROR;
}

type State =
  | { kind: "loading" }
  | { kind: "loaded"; project: Project; stage: Stage }
  | { kind: "error"; message: string };

function StageDetail() {
  const router = useRouter();
  const { id, stageId } = useParams<{ id: string; stageId: string }>();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [eventsKey, setEventsKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  // cacheComponents hides the page instead of unmounting it: close the modal and the panel.
  useLayoutEffect(
    () => () => {
      setCreating(false);
      setEditing(false);
      setOpenTaskId(null);
      setNotice(null);
    },
    [],
  );

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    let current = true;
    getProject(id)
      .then((project) => {
        if (!current) return;
        // Only named stages are listed by the API, so the generic one is never found here.
        const stage = project.stages.find((s) => s.id === stageId);
        setState(
          stage
            ? { kind: "loaded", project, stage }
            : { kind: "error", message: "La etapa no existe." },
        );
        // Left by the task page after deleting a task; null on any other visit.
        setNotice(takeNotice());
      })
      .catch((e) => {
        if (!current) return;
        setState({
          kind: "error",
          message:
            e instanceof ApiError && e.status === 404
              ? "El proyecto no existe."
              : "No pudimos cargar la etapa.",
        });
      });
    return () => {
      current = false;
    };
  }, [id, stageId, router]);

  function changeTaskCount(stageId: string | null, delta: number) {
    setState((current) => {
      if (current.kind !== "loaded") return current;
      const bump = (s: Stage) => (s.id === stageId ? { ...s, taskCount: s.taskCount + delta } : s);
      return {
        kind: "loaded",
        project: { ...current.project, stages: current.project.stages.map(bump) },
        stage: bump(current.stage),
      };
    });
  }

  function onTaskCreated(task: ProjectTask) {
    setCreating(false);
    setNotice(`Creamos la tarea «${task.name}».`);
    setReloadKey((k) => k + 1);
    // The dialog lets the user pick another stage, so the count of the task's own stage is bumped.
    changeTaskCount(task.stageId, 1);
  }

  function onTaskDeleted(task: ProjectTask) {
    setOpenTaskId(null);
    setNotice(`Eliminamos la tarea «${task.name}».`);
    setReloadKey((k) => k + 1);
    changeTaskCount(task.stageId, -1);
    // Its events stay, unlinked, so they leave the stage's list.
    setEventsKey((k) => k + 1);
  }

  /** Saves the edited stage; returns the message to show in the dialog when it fails. */
  async function saveStage(input: StageInput) {
    let updated: Stage;
    try {
      updated = await updateStage(id, stageId, input);
    } catch (err) {
      return updateStageErrorMessage(err);
    }
    setEditing(false);
    setNotice(`Guardamos los cambios de la etapa «${updated.name}».`);
    // The position does not change, so replacing the stage in place keeps the project's order.
    setState((current) =>
      current.kind === "loaded"
        ? {
            kind: "loaded",
            project: {
              ...current.project,
              stages: current.project.stages.map((s) => (s.id === updated.id ? updated : s)),
            },
            stage: updated,
          }
        : current,
    );
  }

  if (state.kind !== "loaded") {
    return (
      <AppShell active="Proyectos">
        <PageHeader title="Etapa" breadcrumb={[{ label: "Proyectos", href: "/projects" }, { label: "Etapa" }]} />
        {state.kind === "loading" ? <Loading /> : <LoadError message={state.message} />}
      </AppShell>
    );
  }

  const { project, stage } = state;
  const details = stageDetails(stage);

  return (
    <AppShell
      active="Proyectos"
      panel={
        openTaskId && (
          <TaskPanel
            projectId={project.id}
            taskId={openTaskId}
            context={`${project.name} · ${stage.name}`}
            onClose={() => setOpenTaskId(null)}
            onDeleted={onTaskDeleted}
            onStatusChanged={() => setReloadKey((k) => k + 1)}
          />
        )
      }
    >
      <PageHeader
        title={stage.name}
        breadcrumb={[
          { label: "Proyectos", href: "/projects" },
          { label: project.name, href: `/projects/${project.id}` },
          { label: stage.name },
        ]}
        badge={<StatusBadge status={stage.status} />}
        subtitle={details.length > 0 ? details.join(" · ") : undefined}
        actions={
          <>
            <DeleteStageButton projectId={project.id} stage={stage} />
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Editar etapa
            </Button>
            <ScheduleEventButton
              link={{ type: "Stage", id: stage.id, projectId: project.id }}
              dueDate={stage.dueDate}
              onSaved={() => setEventsKey((k) => k + 1)}
            />
            <Button icon="plus" onClick={() => setCreating(true)}>
              Nueva tarea
            </Button>
          </>
        }
      />

      {stage.description && <p className="max-w-[720px] text-small whitespace-pre-line text-green">{stage.description}</p>}
      {notice && <Notice>{notice}</Notice>}

      <TasksSection
        projectId={project.id}
        stages={project.stages}
        stageId={stage.id}
        selectedTaskId={openTaskId}
        onOpenTask={setOpenTaskId}
        onAddTask={() => setCreating(true)}
        reloadKey={reloadKey}
      />

      <section aria-labelledby="stage-events" className="flex max-w-[720px] flex-col gap-4">
        <SectionTitle id="stage-events">Eventos</SectionTitle>
        <EventList
          link={{ type: "Stage", id: stage.id }}
          reloadKey={eventsKey}
          emptyTitle="Esta etapa no tiene eventos"
          emptyDescription="Los eventos de la etapa y de sus tareas aparecen acá."
        />
      </section>

      {editing && (
        <StageModal
          stage={toStageInput(stage)}
          // Its own type can be kept; the ones of the other stages cannot be picked.
          unavailableStageNames={project.stages.filter((s) => s.id !== stage.id).map((s) => s.name)}
          onSave={saveStage}
          onClose={() => setEditing(false)}
        />
      )}

      {creating && (
        <NewTaskModal
          projects={[{ id: project.id, name: project.name }]}
          defaultProjectId={project.id}
          defaultStageId={stage.id}
          stages={project.stages}
          onClose={() => setCreating(false)}
          onCreated={onTaskCreated}
        />
      )}
    </AppShell>
  );
}

export default function StagePage() {
  // useParams needs a Suspense boundary because cacheComponents is enabled.
  return (
    <Suspense fallback={<Loading />}>
      <StageDetail />
    </Suspense>
  );
}
