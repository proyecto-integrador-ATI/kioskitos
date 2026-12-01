"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { TasksSection } from "../../../../../components/TasksSection";
import { ApiError } from "../../../../../services/apiError";
import { getToken } from "../../../../../services/auth";
import { getProject, STATUS_LABELS, type Project, type Stage } from "../../../../../services/projects";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; project: Project; stage: Stage }
  | { kind: "error"; message: string };

function StageDetail() {
  const router = useRouter();
  const { id, stageId } = useParams<{ id: string; stageId: string }>();
  const [state, setState] = useState<State>({ kind: "loading" });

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

  if (state.kind === "loading") return <p className="p-8 text-slate-600">Cargando…</p>;
  if (state.kind === "error") {
    return <p role="alert" className="p-8 text-red-700">{state.message}</p>;
  }

  const { project, stage } = state;

  return (
    <main className="mx-auto w-full max-w-3xl p-8">
      <Link href={`/projects/${project.id}`} className="text-sm text-slate-600 hover:underline">
        ← Volver a {project.name}
      </Link>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{stage.name}</h1>
        <Link
          href={`/projects/${project.id}/tasks/new?stageId=${stage.id}`}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white hover:bg-slate-700"
        >
          Nueva tarea
        </Link>
      </div>
      <p className="mt-2 text-sm text-slate-600">Estado: {STATUS_LABELS[stage.status]}</p>

      <TasksSection projectId={project.id} stages={project.stages} stageId={stage.id} />
    </main>
  );
}

export default function StagePage() {
  // useParams needs a Suspense boundary because cacheComponents is enabled.
  return (
    <Suspense fallback={<p className="p-8 text-slate-600">Cargando…</p>}>
      <StageDetail />
    </Suspense>
  );
}
