"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "../../../../../../components/AppShell";
import { LoadError, Loading } from "../../../../../../components/Feedback";
import { PageHeader } from "../../../../../../components/PageHeader";
import { TaskForm, toTaskFormValues, type TaskFormOutput } from "../../../../../../components/TaskForm";
import { ApiError } from "../../../../../../services/apiError";
import { getToken } from "../../../../../../services/auth";
import { setNotice } from "../../../../../../services/notice";
import { getProject, listTags, type Project } from "../../../../../../services/projects";
import { getTask, updateTask, type ProjectTask } from "../../../../../../services/tasks";
import { SESSION_EXPIRED_MESSAGE } from "../../../../../../services/session";

// version changes on every load, so the form is remounted with the latest data.
type State =
  | { kind: "loading" }
  | { kind: "loaded"; project: Project; task: ProjectTask; version: number }
  | { kind: "error"; message: string };

const ERROR_MESSAGES: Record<string, string> = {
  task_not_found: "La tarea no existe.",
  invalid_stage: "Elegí una etapa del proyecto.",
  invalid_data: "Revisá los datos de la tarea.",
};

function toErrorMessage(err: unknown) {
  if (!(err instanceof ApiError)) return "No pudimos guardar los cambios. Probá de nuevo.";
  const errorCode = err.problem?.errorCode;
  if (errorCode && ERROR_MESSAGES[errorCode]) return ERROR_MESSAGES[errorCode];
  if (err.status === 401) return SESSION_EXPIRED_MESSAGE;
  if (err.status === 400) return ERROR_MESSAGES.invalid_data;
  return "No pudimos guardar los cambios. Probá de nuevo.";
}

function EditTaskForm() {
  const router = useRouter();
  const { id, taskId } = useParams<{ id: string; taskId: string }>();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [availableTags, setAvailableTags] = useState<string[]>([]);

  // Runs again every time the hidden page becomes visible (cacheComponents),
  // so the form never shows stale data or unsaved edits from a previous visit.
  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    let current = true;
    Promise.all([getProject(id), getTask(id, taskId)])
      .then(([project, task]) => {
        if (!current) return;
        setState((prev) => ({
          kind: "loaded",
          project,
          task,
          version: prev.kind === "loaded" ? prev.version + 1 : 0,
        }));
      })
      .catch((e) => {
        if (!current) return;
        setState({
          kind: "error",
          message:
            e instanceof ApiError && e.status === 404
              ? "La tarea no existe."
              : "No pudimos cargar la tarea.",
        });
      });
    // Without the existing tags the user can still type new ones.
    listTags()
      .then((t) => {
        if (current) setAvailableTags(t.map((tag) => tag.name));
      })
      .catch(() => {
        if (current) setAvailableTags([]);
      });
    return () => {
      current = false;
    };
  }, [id, taskId, router]);

  if (state.kind !== "loaded") {
    return (
      <>
        <PageHeader title="Editar tarea" breadcrumb={[{ label: "Proyectos", href: "/projects" }, { label: "Editar tarea" }]} />
        {state.kind === "loading" ? <Loading /> : <LoadError message={state.message} />}
      </>
    );
  }

  const { project, task, version } = state;
  const stages = project.hasStages ? project.stages : [];
  const detailHref = `/projects/${project.id}/tasks/${task.id}`;

  async function onSubmit(data: TaskFormOutput) {
    try {
      const updated = await updateTask(project.id, task.id, {
        ...data,
        stageId: project.hasStages ? data.stageId : undefined,
      });
      setNotice(`Guardamos los cambios de la tarea "${updated.name}".`);
      router.push(detailHref);
      return null;
    } catch (err) {
      return toErrorMessage(err);
    }
  }

  return (
    <>
      <PageHeader
        title="Editar tarea"
        breadcrumb={[
          { label: "Proyectos", href: "/projects" },
          { label: project.name, href: `/projects/${project.id}` },
          { label: "Editar tarea" },
        ]}
      />

      <TaskForm
        key={`${task.id}-${version}`}
        stages={stages}
        availableTags={availableTags}
        initialValues={toTaskFormValues(task)}
        submitLabel="Guardar cambios"
        submittingLabel="Guardando…"
        cancelHref={detailHref}
        onSubmit={onSubmit}
      />
    </>
  );
}

export default function EditTaskPage() {
  // useParams needs a Suspense boundary because cacheComponents is enabled.
  return (
    <AppShell active="Proyectos">
      <Suspense fallback={<Loading />}>
        <EditTaskForm />
      </Suspense>
    </AppShell>
  );
}
