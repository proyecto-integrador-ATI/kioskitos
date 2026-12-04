"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useState } from "react";
import { StageModal } from "../../../components/StageModal";
import { TasksSection } from "../../../components/TasksSection";
import { ApiError } from "../../../services/apiError";
import { getToken } from "../../../services/auth";
import { takeNotice } from "../../../services/notice";
import {
  addStage,
  formatDate,
  getProject,
  stageDetails,
  STATUS_LABELS,
  type Project,
  type Stage,
  type StageInput,
} from "../../../services/projects";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; project: Project }
  | { kind: "error"; message: string };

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
  if (err.status === 401) return "Tu sesión venció. Volvé a iniciar sesión.";
  if (err.status === 400) return ADD_STAGE_ERRORS.invalid_data;
  return ADD_STAGE_GENERIC_ERROR;
}

function ProjectDetail() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  // The detail is reached from two lists; "from" says which one the back link returns to.
  const fromAllProjects = useSearchParams().get("from") === "projects";
  const [state, setState] = useState<State>({ kind: "loading" });
  const [addingStage, setAddingStage] = useState(false);
  // One notice for the whole page: the one-shot notice left by another page, or the stage just added.
  const [notice, setNotice] = useState<string | null>(null);

  // With cacheComponents, Next hides the page with <Activity> instead of unmounting it.
  // Close the dialog and drop the notice when the page is hidden, so coming back starts clean.
  useLayoutEffect(
    () => () => {
      setAddingStage(false);
      setNotice(null);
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

  if (state.kind === "loading") return <p className="p-8 text-slate-600">Cargando…</p>;
  if (state.kind === "error") {
    return <p role="alert" className="p-8 text-red-700">{state.message}</p>;
  }

  const { project } = state;

  return (
    <main className="mx-auto w-full max-w-3xl p-8">
      {fromAllProjects ? (
        <Link href="/projects" className="text-sm text-slate-600 hover:underline">
          ← Volver a todos los proyectos
        </Link>
      ) : (
        <Link
          href={`/clients/${project.clientId}/projects`}
          className="text-sm text-slate-600 hover:underline"
        >
          ← Volver a los proyectos del cliente
        </Link>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{project.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/projects/${project.id}/edit${fromAllProjects ? "?from=projects" : ""}`}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm hover:bg-slate-100"
          >
            Editar proyecto
          </Link>
          <Link
            href={`/projects/${project.id}/tasks/new`}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white hover:bg-slate-700"
          >
            Nueva tarea
          </Link>
        </div>
      </div>

      {notice && (
        <p role="status" className="mt-4 rounded-md border border-slate-300 bg-white p-3 text-sm">
          {notice}
        </p>
      )}

      <dl className="mt-6 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="font-medium">Estado</dt>
        <dd>{STATUS_LABELS[project.status]}</dd>
        <dt className="font-medium">Fecha de entrega</dt>
        <dd>{project.dueDate ? formatDate(project.dueDate) : "Sin fecha"}</dd>
        <dt className="font-medium">Etapas</dt>
        <dd className="flex flex-col gap-2">
          {project.stages.length > 0 ? (
            <ol className="flex list-decimal flex-col gap-2 pl-5">
              {project.stages.map((s) => {
                const details = stageDetails(s);
                return (
                  <li key={s.id}>
                    <Link href={`/projects/${project.id}/stages/${s.id}`} className="hover:underline">
                      {s.name}
                    </Link>{" "}
                    <span className="text-slate-500">({STATUS_LABELS[s.status]})</span>{" "}
                    <Link
                      href={`/projects/${project.id}/tasks/new?stageId=${s.id}`}
                      aria-label={`Nueva tarea en ${s.name}`}
                      className="text-slate-600 hover:underline"
                    >
                      + Tarea
                    </Link>
                    {details.length > 0 && (
                      <span className="block text-slate-500">{details.join(" · ")}</span>
                    )}
                    {s.description && <span className="block whitespace-pre-line">{s.description}</span>}
                  </li>
                );
              })}
            </ol>
          ) : (
            "Sin etapas"
          )}
          {project.hasStages && (
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setAddingStage(true);
              }}
              className="w-fit rounded-full border border-green px-4 py-1 text-small font-medium text-green hover:bg-white"
            >
              Agregar etapa
            </button>
          )}
        </dd>
        <dt className="font-medium">Etiquetas</dt>
        <dd>{project.tags.length > 0 ? project.tags.map((t) => t.name).join(", ") : "Sin etiquetas"}</dd>
        <dt className="font-medium">Descripción</dt>
        <dd className="whitespace-pre-line">{project.description ?? "—"}</dd>
        <dt className="font-medium">Objetivos</dt>
        <dd className="whitespace-pre-line">{project.objectives ?? "—"}</dd>
        <dt className="font-medium">Alcance</dt>
        <dd className="whitespace-pre-line">{project.scope ?? "—"}</dd>
      </dl>

      <TasksSection projectId={project.id} stages={project.stages} />

      {addingStage && (
        <StageModal
          unavailableStageNames={project.stages.map((s) => s.name)}
          onSave={(input) => saveStage(project.id, input)}
          onClose={() => setAddingStage(false)}
        />
      )}
    </main>
  );
}

export default function ProjectPage() {
  // useParams needs a Suspense boundary because cacheComponents is enabled.
  return (
    <Suspense fallback={<p className="p-8 text-slate-600">Cargando…</p>}>
      <ProjectDetail />
    </Suspense>
  );
}