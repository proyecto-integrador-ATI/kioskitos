"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ApiError } from "../../../../../services/apiError";
import { getToken } from "../../../../../services/auth";
import { takeNotice } from "../../../../../services/notice";
import { formatDate, getProject, STATUS_LABELS, type Project } from "../../../../../services/projects";
import { formatHours, getTask, type ProjectTask } from "../../../../../services/tasks";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; project: Project; task: ProjectTask }
  | { kind: "error"; message: string };

function TaskDetail() {
  const router = useRouter();
  const { id, taskId } = useParams<{ id: string; taskId: string }>();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [notice, setNoticeMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    let current = true;
    // The project gives the stage name and the back link; the task only carries the stage id.
    Promise.all([getProject(id), getTask(id, taskId)])
      .then(([project, task]) => {
        if (!current) return;
        setState({ kind: "loaded", project, task });
        // Set by the edit page after saving; null on any other visit.
        setNoticeMessage(takeNotice());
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
    return () => {
      current = false;
    };
  }, [id, taskId, router]);

  if (state.kind === "loading") return <p className="p-8 text-slate-600">Cargando…</p>;
  if (state.kind === "error") {
    return <p role="alert" className="p-8 text-red-700">{state.message}</p>;
  }

  const { project, task } = state;
  const stage = project.stages.find((s) => s.id === task.stageId);

  return (
    <main className="mx-auto w-full max-w-3xl p-8">
      {stage ? (
        <Link
          href={`/projects/${project.id}/stages/${stage.id}`}
          className="text-sm text-slate-600 hover:underline"
        >
          ← Volver a {stage.name}
        </Link>
      ) : (
        <Link href={`/projects/${project.id}`} className="text-sm text-slate-600 hover:underline">
          ← Volver a {project.name}
        </Link>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{task.name}</h1>
        <Link
          href={`/projects/${project.id}/tasks/${task.id}/edit`}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white hover:bg-slate-700"
        >
          Editar tarea
        </Link>
      </div>
      {notice && (
        <p role="status" className="mt-4 rounded-md border border-slate-300 bg-white p-3 text-sm">
          {notice}
        </p>
      )}

      <dl className="mt-6 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="font-medium">Proyecto</dt>
        <dd>
          <Link href={`/projects/${project.id}`} className="hover:underline">
            {project.name}
          </Link>
        </dd>
        {stage && (
          <>
            <dt className="font-medium">Etapa</dt>
            <dd>{stage.name}</dd>
          </>
        )}
        <dt className="font-medium">Estado</dt>
        <dd>{STATUS_LABELS[task.status]}</dd>
        <dt className="font-medium">Fecha de entrega</dt>
        <dd>{task.dueDate ? formatDate(task.dueDate) : "Sin fecha"}</dd>
        <dt className="font-medium">Horas</dt>
        <dd>{formatHours(task)}</dd>
        <dt className="font-medium">Entregable</dt>
        <dd>{task.hasDeliverable ? "Sí" : "No"}</dd>
        <dt className="font-medium">Etiquetas</dt>
        <dd>{task.tags.length > 0 ? task.tags.map((t) => t.name).join(", ") : "Sin etiquetas"}</dd>
        <dt className="font-medium">Descripción</dt>
        <dd className="whitespace-pre-line">{task.description ?? "—"}</dd>
        <dt className="font-medium">Comentarios</dt>
        <dd className="whitespace-pre-line">{task.comments ?? "—"}</dd>
      </dl>
    </main>
  );
}

export default function TaskPage() {
  // useParams needs a Suspense boundary because cacheComponents is enabled.
  return (
    <Suspense fallback={<p className="p-8 text-slate-600">Cargando…</p>}>
      <TaskDetail />
    </Suspense>
  );
}
