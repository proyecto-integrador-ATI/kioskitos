"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { AppShell } from "../../../../components/AppShell";
import { ButtonLink } from "../../../../components/Button";
import { ClientProjectsList } from "../../../../components/ClientProjectsList";
import { Loading } from "../../../../components/Feedback";
import { PageHeader } from "../../../../components/PageHeader";
import { ProjectRowHeader } from "../../../../components/ProjectRow";
import { getToken } from "../../../../services/auth";

function ClientProjects() {
  const router = useRouter();
  const { clientId } = useParams<{ clientId: string }>();

  useEffect(() => {
    if (!getToken()) router.replace("/login");
  }, [router]);

  return (
    <>
      <PageHeader
        title="Proyectos del cliente"
        breadcrumb={[
          { label: "Clientes", href: "/clients" },
          { label: "Cliente", href: `/clients/${clientId}` },
          { label: "Proyectos" },
        ]}
        actions={
          <ButtonLink icon="plus" href={`/clients/${clientId}/projects/new`}>
            Nuevo proyecto
          </ButtonLink>
        }
      />
      <div>
        <ProjectRowHeader showClient={false} />
        <ClientProjectsList clientId={clientId} />
      </div>
    </>
  );
}

export default function ClientProjectsPage() {
  return (
    <AppShell active="Clientes">
      {/* useParams needs a Suspense boundary because cacheComponents is enabled. */}
      <Suspense fallback={<Loading />}>
        <ClientProjects />
      </Suspense>
    </AppShell>
  );
}
