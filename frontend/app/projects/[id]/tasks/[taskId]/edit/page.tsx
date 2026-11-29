"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { TaskForm, toTaskFormValues, type TaskFormOutput } from "../../../../../../components/TaskForm";
import { ApiError } from "../../../../../../services/apiError";
import { getToken } from "../../../../../../services/auth";
import { setNotice } from "../../../../../../services/notice";
import { getProject, listTags, type Project } from "../../../../../../services/projects";
import { getTask, updateTask, type ProjectTask } from "../../../../../../services/tasks";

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
  if (err.status === 401) return "Tu sesión venció. Volvé a iniciar sesión.";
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

  if (state.kind === "loading") return <p className="p-8 text-slate-600">Cargando…</p>;
  if (state.kind === "error") {
    return <p role="alert" className="p-8 text-red-700">{state.message}</p>;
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
    <main className="mx-auto w-full max-w-3xl p-8">
      <Link href={detailHref} className="text-sm text-slate-600 hover:underline">
        ← Volver a la tarea
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Editar tarea</h1>
      <p className="mt-1 text-sm text-slate-600">{project.name}</p>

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
    </main>
  );
}

export default function EditTaskPage() {
  // useParams needs a Suspense boundary because cacheComponents is enabled.
  return (
    <Suspense fallback={<p className="p-8 text-slate-600">Cargando…</p>}>
      <EditTaskForm />
    </Suspense>
  );
}
