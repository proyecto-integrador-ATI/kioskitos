"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  ProjectForm,
  toProjectFormValues,
  type ProjectFormData,
} from "../../../../components/ProjectForm";
import { ApiError } from "../../../../services/apiError";
import { getToken } from "../../../../services/auth";
import { listClients, type ClientSummary } from "../../../../services/clients";
import { getProject, listTags, updateProject, type Project, type Tag } from "../../../../services/projects";

// version changes on every load, so the form is remounted with the latest data.
type State =
  | { kind: "loading" }
  | {
      kind: "loaded";
      projectId: string;
      project: Project;
      clients: ClientSummary[];
      tags: string[];
      version: number;
    }
  | { kind: "notFound"; projectId: string }
  | { kind: "error"; projectId: string };

function EditProject() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  // Keeps the "from" of the detail, so its back link still returns to the right list.
  const fromAllProjects = useSearchParams().get("from") === "projects";
  const detailHref = `/projects/${id}${fromAllProjects ? "?from=projects" : ""}`;

  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  // Runs again every time the hidden page becomes visible (cacheComponents), so the form
  // never shows stale data or edits left unsaved by a cancel.
  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    let current = true;
    Promise.all([
      getProject(id),
      listClients(),
      // Without the existing tags the user can still type new ones.
      listTags().catch((): Tag[] => []),
    ])
      .then(([project, clients, tags]) => {
        if (!current) return;
        setState((prev) => ({
          kind: "loaded",
          projectId: id,
          project,
          clients,
          tags: tags.map((t) => t.name),
          version: prev.kind === "loaded" ? prev.version + 1 : 0,
        }));
      })
      .catch((e) => {
        if (!current) return;
        setState(
          e instanceof ApiError && e.status === 404
            ? { kind: "notFound", projectId: id }
            : { kind: "error", projectId: id },
        );
      });
    return () => {
      current = false;
    };
  }, [router, id, attempt]);

  function retry() {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }

  async function save(data: ProjectFormData) {
    await updateProject(id, {
      clientId: data.clientId,
      name: data.name,
      description: data.description,
      objectives: data.objectives,
      scope: data.scope,
      status: data.status,
      dueDate: data.dueDate,
      tags: data.tags,
    });
    router.push(detailHref);
  }

  const view =
    state.kind !== "loading" && state.projectId === id ? state : { kind: "loading" as const };

  return (
    <main className="mx-auto w-full max-w-3xl p-8">
      <Link href={detailHref} className="text-sm text-slate-600 hover:underline">
        ← Volver al proyecto
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Editar proyecto</h1>

      {view.kind === "loading" && (
        <p role="status" className="mt-4 text-slate-600">
          Cargando proyecto…
        </p>
      )}

      {view.kind === "notFound" && (
        <p role="alert" className="mt-4 text-red-700">
          No encontramos este proyecto.
        </p>
      )}

      {view.kind === "error" && (
        <div role="alert" className="mt-4 flex flex-col items-start gap-3">
          <p className="text-red-700">No pudimos cargar el proyecto.</p>
          <button
            type="button"
            onClick={retry}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm hover:bg-slate-100"
          >
            Reintentar
          </button>
        </div>
      )}

      {view.kind === "loaded" && (
        <ProjectForm
          key={view.version}
          mode="edit"
          defaultValues={toProjectFormValues(view.project)}
          availableTags={view.tags}
          clients={view.clients}
          submitLabel="Guardar cambios"
          submittingLabel="Guardando…"
          failureMessage="No pudimos guardar los cambios. Probá de nuevo."
          onSubmit={save}
          cancelHref={detailHref}
        />
      )}
    </main>
  );
}

export default function EditProjectPage() {
  // useParams needs a Suspense boundary because cacheComponents is enabled.
  return (
    <Suspense fallback={<p className="p-8 text-slate-600">Cargando…</p>}>
      <EditProject />
    </Suspense>
  );
}