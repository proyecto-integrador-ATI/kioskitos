"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { TaskForm, type TaskFormOutput } from "../../../../../components/TaskForm";
import { ApiError } from "../../../../../services/apiError";
import { getToken } from "../../../../../services/auth";
import { setNotice } from "../../../../../services/notice";
import { getProject, listTags, type Project } from "../../../../../services/projects";
import { createTask } from "../../../../../services/tasks";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; project: Project }
  | { kind: "error"; message: string };

const ERROR_MESSAGES: Record<string, string> = {
  project_not_found: "El proyecto no existe.",
  invalid_stage: "Elegí una etapa del proyecto.",
  invalid_data: "Revisá los datos de la tarea.",
};

function toErrorMessage(err: unknown) {
  if (!(err instanceof ApiError)) return "No pudimos crear la tarea. Probá de nuevo.";
  const errorCode = err.problem?.errorCode;
  if (errorCode && ERROR_MESSAGES[errorCode]) return ERROR_MESSAGES[errorCode];
  if (err.status === 401) return "Tu sesión venció. Volvé a iniciar sesión.";
  if (err.status === 400) return ERROR_MESSAGES.invalid_data;
  return "No pudimos crear la tarea. Probá de nuevo.";
}

function NewTaskForm() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  // Set when "Nueva tarea" is opened from a stage, to preselect it.
  const stageIdParam = useSearchParams().get("stageId") ?? undefined;
  const [state, setState] = useState<State>({ kind: "loading" });
  const [availableTags, setAvailableTags] = useState<string[]>([]);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    getProject(id)
      .then((project) => setState({ kind: "loaded", project }))
      .catch((e) =>
        setState({
          kind: "error",
          message:
            e instanceof ApiError && e.status === 404
              ? "El proyecto no existe."
              : "No pudimos cargar el proyecto.",
        }),
      );
    // Without the existing tags the user can still type new ones.
    listTags()
      .then((t) => setAvailableTags(t.map((tag) => tag.name)))
      .catch(() => setAvailableTags([]));
  }, [id, router]);

  if (state.kind === "loading") return <p className="p-8 text-slate-600">Cargando…</p>;
  if (state.kind === "error") {
    return <p role="alert" className="p-8 text-red-700">{state.message}</p>;
  }

  const { project } = state;
  const stages = project.hasStages ? project.stages : [];
  const defaultStageId = stages.some((s) => s.id === stageIdParam) ? stageIdParam : undefined;

  async function onSubmit(data: TaskFormOutput) {
    try {
      const task = await createTask(project.id, {
        ...data,
        stageId: project.hasStages ? data.stageId : undefined,
      });
      setNotice(`Creamos la tarea "${task.name}".`);
      router.push(`/projects/${project.id}`);
      return null;
    } catch (err) {
      return toErrorMessage(err);
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl p-8">
      <Link href={`/projects/${project.id}`} className="text-sm text-slate-600 hover:underline">
        ← Volver al proyecto
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Nueva tarea</h1>
      <p className="mt-1 text-sm text-slate-600">{project.name}</p>

      <TaskForm
        // Remount when the project or the preselected stage changes: the hidden page is reused.
        key={`${project.id}-${defaultStageId ?? ""}`}
        stages={stages}
        availableTags={availableTags}
        defaultStageId={defaultStageId}
        submitLabel="Crear tarea"
        submittingLabel="Creando…"
        cancelHref={`/projects/${project.id}`}
        onSubmit={onSubmit}
      />
    </main>
  );
}

export default function NewTaskPage() {
  // useParams needs a Suspense boundary because cacheComponents is enabled.
  return (
    <Suspense fallback={<p className="p-8 text-slate-600">Cargando…</p>}>
      <NewTaskForm />
    </Suspense>
  );
}
