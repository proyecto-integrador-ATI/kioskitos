"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "../../../../components/AppShell";
import { ClientForm, toFormValues, type ClientFormData } from "../../../../components/ClientForm";
import { Alert, LoadError, Loading } from "../../../../components/Feedback";
import { PageHeader } from "../../../../components/PageHeader";
import { ApiError } from "../../../../services/apiError";
import { getToken } from "../../../../services/auth";
import { getClient, updateClient, type Client } from "../../../../services/clients";

// version changes on every load, so the form is remounted with the latest data.
type State =
  | { kind: "loading" }
  | { kind: "loaded"; clientId: string; client: Client; version: number }
  | { kind: "notFound"; clientId: string }
  | { kind: "error"; clientId: string };

function EditClient() {
  const router = useRouter();
  const { clientId } = useParams<{ clientId: string }>();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  // Runs again every time the hidden page becomes visible (cacheComponents),
  // so the form never shows stale data or unsaved edits from a previous visit.
  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    let current = true;
    getClient(clientId)
      .then((client) => {
        if (!current) return;
        setState((prev) => ({
          kind: "loaded",
          clientId,
          client,
          version: prev.kind === "loaded" ? prev.version + 1 : 0,
        }));
      })
      .catch((e) => {
        if (!current) return;
        setState(
          e instanceof ApiError && e.status === 404
            ? { kind: "notFound", clientId }
            : { kind: "error", clientId },
        );
      });
    return () => {
      current = false;
    };
  }, [router, clientId, attempt]);

  function retry() {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }

  async function save(data: ClientFormData) {
    const client = await updateClient(clientId, data);
    return (
      <>
        Guardamos los cambios de {client.name}.{" "}
        <Link href={`/clients/${clientId}`} className="font-medium underline">
          Ver cliente
        </Link>
      </>
    );
  }

  const view = state.kind !== "loading" && state.clientId === clientId ? state : { kind: "loading" as const };
  const clientName = view.kind === "loaded" ? view.client.name : "Cliente";

  return (
    <>
      <PageHeader
        title="Editar cliente"
        breadcrumb={[
          { label: "Clientes", href: "/clients" },
          { label: clientName, href: `/clients/${clientId}` },
          { label: "Editar" },
        ]}
      />

      {view.kind === "loading" && <Loading>Cargando cliente…</Loading>}
      {view.kind === "notFound" && <Alert>No encontramos este cliente.</Alert>}
      {view.kind === "error" && <LoadError message="No pudimos cargar el cliente." onRetry={retry} />}

      {view.kind === "loaded" && (
        <ClientForm
          key={view.version}
          defaultValues={toFormValues(view.client)}
          submitLabel="Guardar cambios"
          submittingLabel="Guardando…"
          failureMessage="No pudimos guardar los cambios. Probá de nuevo."
          onSubmit={save}
          resetOnSuccess={false}
          cancelHref={`/clients/${clientId}`}
        />
      )}
    </>
  );
}

export default function EditClientPage() {
  return (
    <AppShell active="Clientes">
      {/* useParams needs a Suspense boundary because cacheComponents is enabled. */}
      <Suspense fallback={<Loading />}>
        <EditClient />
      </Suspense>
    </AppShell>
  );
}
