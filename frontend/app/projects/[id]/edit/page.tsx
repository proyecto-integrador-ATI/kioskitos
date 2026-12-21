"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "../../../../components/AppShell";
import { Alert, LoadError, Loading } from "../../../../components/Feedback";
import { PageHeader } from "../../../../components/PageHeader";
import {
  ProjectForm,
  toProjectFormValues,
  type ProjectFormData,
} from "../../../../components/ProjectForm";
import { ApiError } from "../../../../services/apiError";
import { getToken } from "../../../../services/auth";
import { listClients, type ClientSummary } from "../../../../services/clients";
import { getProject, listTags, updateProject, type Project, type Tag } from "../../../../services/projects";

// formKey changes on every load, so the form is remounted with the latest data.
type State =
  | { kind: "loading" }
  | {
      kind: "loaded";
      projectId: string;
      project: Project;
      clients: ClientSummary[];
      tags: string[];
      formKey: number;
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
          formKey: prev.kind === "loaded" ? prev.formKey + 1 : 0,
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

  async function save(version: number, data: ProjectFormData) {
    await updateProject(id, {
      clientId: data.clientId,
      name: data.name,
      description: data.description,
      objectives: data.objectives,
      scope: data.scope,
      status: data.status,
      dueDate: data.dueDate,
      tags: data.tags,
      version,
    });
    router.push(detailHref);
  }

  const view =
    state.kind !== "loading" && state.projectId === id ? state : { kind: "loading" as const };

  const projectName = view.kind === "loaded" ? view.project.name : "Proyecto";

  return (
    <AppShell active={fromAllProjects ? "Proyectos" : "Clientes"}>
      <PageHeader
        title="Editar proyecto"
        breadcrumb={[
          { label: "Proyectos", href: "/projects" },
          { label: projectName, href: detailHref },
          { label: "Editar" },
        ]}
      />

      {view.kind === "loading" && <Loading>Cargando proyecto…</Loading>}
      {view.kind === "notFound" && <Alert>No encontramos este proyecto.</Alert>}
      {view.kind === "error" && <LoadError message="No pudimos cargar el proyecto." onRetry={retry} />}

      {view.kind === "loaded" && (
        <ProjectForm
          key={view.formKey}
          mode="edit"
          defaultValues={toProjectFormValues(view.project)}
          availableTags={view.tags}
          clients={view.clients}
          submitLabel="Guardar cambios"
          submittingLabel="Guardando…"
          failureMessage="No pudimos guardar los cambios. Probá de nuevo."
          onSubmit={(data) => save(view.project.version, data)}
          cancelHref={detailHref}
        />
      )}
    </AppShell>
  );
}

export default function EditProjectPage() {
  // useParams needs a Suspense boundary because cacheComponents is enabled.
  return (
    <Suspense fallback={<Loading />}>
      <EditProject />
    </Suspense>
  );
}
