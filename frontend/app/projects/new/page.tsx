"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "../../../components/AppShell";
import { ButtonLink } from "../../../components/Button";
import { EmptyState, LoadError, Loading } from "../../../components/Feedback";
import { PageHeader } from "../../../components/PageHeader";
import { emptyProjectForm, ProjectForm, type ProjectFormData } from "../../../components/ProjectForm";
import { getToken } from "../../../services/auth";
import { listClients, type ClientSummary } from "../../../services/clients";
import { createProject, listTags } from "../../../services/projects";

type ClientsState = { kind: "loading" } | { kind: "loaded"; clients: ClientSummary[] } | { kind: "error" };

/** Creates a project from the projects listing, choosing its client in the form. */
export default function NewProjectPage() {
  const router = useRouter();
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [clients, setClients] = useState<ClientsState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    let current = true;
    // Without the existing tags the user can still type new ones.
    listTags()
      .then((t) => current && setAvailableTags(t.map((tag) => tag.name)))
      .catch(() => current && setAvailableTags([]));
    listClients()
      .then((list) => current && setClients({ kind: "loaded", clients: list }))
      .catch(() => current && setClients({ kind: "error" }));
    return () => {
      current = false;
    };
  }, [router, attempt]);

  async function create(data: ProjectFormData) {
    const project = await createProject({ ...data, stages: data.hasStages ? data.stages : [] });
    router.push(`/projects/${project.id}`);
  }

  return (
    <AppShell active="Proyectos">
      <PageHeader
        title="Nuevo proyecto"
        breadcrumb={[{ label: "Proyectos", href: "/projects" }, { label: "Nuevo proyecto" }]}
      />

      {clients.kind === "loading" && <Loading />}
      {clients.kind === "error" && (
        <LoadError
          message="No pudimos cargar tus clientes."
          onRetry={() => {
            setClients({ kind: "loading" });
            setAttempt((n) => n + 1);
          }}
        />
      )}
      {clients.kind === "loaded" && clients.clients.length === 0 && (
        <EmptyState
          title="Primero registrá un cliente."
          description="Cada proyecto pertenece a un cliente."
          action={
            <ButtonLink href="/clients/new" variant="secondary">
              Registrar cliente
            </ButtonLink>
          }
        />
      )}
      {clients.kind === "loaded" && clients.clients.length > 0 && (
        <ProjectForm
          mode="create"
          defaultValues={emptyProjectForm("")}
          availableTags={availableTags}
          clients={clients.clients}
          submitLabel="Crear proyecto"
          submittingLabel="Creando…"
          failureMessage="No pudimos crear el proyecto. Probá de nuevo."
          onSubmit={create}
          cancelHref="/projects"
        />
      )}
    </AppShell>
  );
}
