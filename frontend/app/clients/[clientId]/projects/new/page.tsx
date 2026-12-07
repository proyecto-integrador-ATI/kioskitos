"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "../../../../../components/AppShell";
import { Loading } from "../../../../../components/Feedback";
import { PageHeader } from "../../../../../components/PageHeader";
import { emptyProjectForm, ProjectForm, type ProjectFormData } from "../../../../../components/ProjectForm";
import { getToken } from "../../../../../services/auth";
import { listClients, type ClientSummary } from "../../../../../services/clients";
import { createProject, listTags } from "../../../../../services/projects";

function NewProjectForm() {
  const router = useRouter();
  const { clientId } = useParams<{ clientId: string }>();

  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [clients, setClients] = useState<ClientSummary[]>([]);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    // Without the existing tags the user can still type new ones.
    listTags()
      .then((t) => setAvailableTags(t.map((tag) => tag.name)))
      .catch(() => setAvailableTags([]));
    // Without the clients the project still goes to this one; the select is just hidden.
    listClients()
      .then(setClients)
      .catch(() => setClients([]));
  }, [router]);

  async function create(data: ProjectFormData) {
    const project = await createProject({
      ...data,
      stages: data.hasStages ? data.stages : [],
    });
    router.push(`/projects/${project.id}`);
  }

  const clientName = clients.find((c) => c.id === clientId)?.name ?? "Cliente";

  return (
    <>
      <PageHeader
        title="Nuevo proyecto"
        breadcrumb={[
          { label: "Clientes", href: "/clients" },
          { label: clientName, href: `/clients/${clientId}` },
          { label: "Nuevo proyecto" },
        ]}
      />
      <ProjectForm
        mode="create"
        defaultValues={emptyProjectForm(clientId)}
        availableTags={availableTags}
        clients={clients}
        submitLabel="Crear proyecto"
        submittingLabel="Creando…"
        failureMessage="No pudimos crear el proyecto. Probá de nuevo."
        onSubmit={create}
        cancelHref={`/clients/${clientId}`}
      />
    </>
  );
}

export default function NewProjectPage() {
  return (
    <AppShell active="Clientes">
      {/* useParams needs a Suspense boundary because cacheComponents is enabled. */}
      <Suspense fallback={<Loading />}>
        <NewProjectForm />
      </Suspense>
    </AppShell>
  );
}
