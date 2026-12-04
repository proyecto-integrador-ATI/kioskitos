"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  emptyProjectForm,
  ProjectForm,
  type ProjectFormData,
} from "../../../../../components/ProjectForm";
import { getToken } from "../../../../../services/auth";
import { createProject, listTags } from "../../../../../services/projects";

function NewProjectForm() {
  const router = useRouter();
  const { clientId } = useParams<{ clientId: string }>();

  const [availableTags, setAvailableTags] = useState<string[]>([]);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    // Without the existing tags the user can still type new ones.
    listTags()
      .then((t) => setAvailableTags(t.map((tag) => tag.name)))
      .catch(() => setAvailableTags([]));
  }, [router]);

  async function create(data: ProjectFormData) {
    const project = await createProject({
      ...data,
      clientId,
      stages: data.hasStages ? data.stages : [],
    });
    router.push(`/projects/${project.id}`);
  }

  return (
    <main className="mx-auto w-full max-w-3xl p-8">
      <Link href={`/clients/${clientId}/projects`} className="text-sm text-slate-600 hover:underline">
        ← Volver a los proyectos
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Nuevo proyecto</h1>

      <ProjectForm
        mode="create"
        defaultValues={emptyProjectForm(clientId)}
        availableTags={availableTags}
        submitLabel="Crear proyecto"
        submittingLabel="Creando…"
        failureMessage="No pudimos crear el proyecto. Probá de nuevo."
        onSubmit={create}
      />
    </main>
  );
}

export default function NewProjectPage() {
  // useParams needs a Suspense boundary because cacheComponents is enabled.
  return (
    <Suspense fallback={<p className="p-8 text-slate-600">Cargando…</p>}>
      <NewProjectForm />
    </Suspense>
  );
}
