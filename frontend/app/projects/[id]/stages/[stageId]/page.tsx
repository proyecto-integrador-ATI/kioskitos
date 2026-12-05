"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useState } from "react";
import { AppShell } from "../../../../../components/AppShell";
import { Button } from "../../../../../components/Button";
import { LoadError, Loading, Notice } from "../../../../../components/Feedback";
import { NewTaskModal } from "../../../../../components/NewTaskModal";
import { PageHeader } from "../../../../../components/PageHeader";
import { StatusBadge } from "../../../../../components/StatusBadge";
import { TaskPanel } from "../../../../../components/TaskPanel";
import { TasksSection } from "../../../../../components/TasksSection";
import { ApiError } from "../../../../../services/apiError";
import { getToken } from "../../../../../services/auth";
import { getProject, stageDetails, type Project, type Stage } from "../../../../../services/projects";
import type { ProjectTask } from "../../../../../services/tasks";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; project: Project; stage: Stage }
  | { kind: "error"; message: string };

function StageDetail() {
  const router = useRouter();
  const { id, stageId } = useParams<{ id: string; stageId: string }>();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [creating, setCreating] = useState(false);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  // cacheComponents hides the page instead of unmounting it: close the modal and the panel.
  useLayoutEffect(
    () => () => {
      setCreating(false);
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

  function onTaskCreated(task: ProjectTask) {
    setCreating(false);
    setNotice(`Creamos la tarea «${task.name}».`);
    setReloadKey((k) => k + 1);
    // The dialog lets the user pick another stage, so the count of the task's own stage is bumped.
    setState((current) => {
      if (current.kind !== "loaded") return current;
      const bump = (s: Stage) => (s.id === task.stageId ? { ...s, taskCount: s.taskCount + 1 } : s);
      return {
        kind: "loaded",
        project: { ...current.project, stages: current.project.stages.map(bump) },
        stage: bump(current.stage),
      };
    });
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
          <Button icon="plus" onClick={() => setCreating(true)}>
            Nueva tarea
          </Button>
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
