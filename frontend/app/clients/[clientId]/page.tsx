"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "../../../components/AppShell";
import { ButtonLink } from "../../../components/Button";
import { ClientProjectsList } from "../../../components/ClientProjectsList";
import { DeleteClientButton } from "../../../components/DeleteClientButton";
import { EventList } from "../../../components/EventList";
import { Alert, LoadError, Loading } from "../../../components/Feedback";
import { PageHeader, SectionTitle } from "../../../components/PageHeader";
import { ScheduleEventButton } from "../../../components/ScheduleEventButton";
import { Tabs, tabPanelId } from "../../../components/Tabs";
import { ApiError } from "../../../services/apiError";
import { getToken } from "../../../services/auth";
import { getClient, type Client } from "../../../services/clients";

// Each state remembers which client it belongs to, so a stale detail is never shown for another id.
type State =
  | { kind: "loading" }
  | { kind: "loaded"; clientId: string; client: Client }
  | { kind: "notFound"; clientId: string }
  | { kind: "error"; clientId: string };

const CLIENTS_CRUMB = { label: "Clientes", href: "/clients" };

const TABS = ["Información", "Eventos"] as const;
type ClientTab = (typeof TABS)[number];

function ClientDetail() {
  const router = useRouter();
  const { clientId } = useParams<{ clientId: string }>();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  // Runs again every time the hidden page becomes visible (cacheComponents),
  // so the detail reflects the latest changes.
  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    let current = true;
    getClient(clientId)
      .then((client) => current && setState({ kind: "loaded", clientId, client }))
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

  const view = state.kind !== "loading" && state.clientId === clientId ? state : { kind: "loading" as const };

  if (view.kind === "loaded") return <ClientInfo key={view.client.id} client={view.client} />;

  return (
    <>
      <PageHeader title="Cliente" breadcrumb={[CLIENTS_CRUMB, { label: "Cliente" }]} />
      {view.kind === "loading" && <Loading>Cargando cliente…</Loading>}
      {view.kind === "notFound" && <Alert>No encontramos este cliente.</Alert>}
      {view.kind === "error" && <LoadError message="No pudimos cargar el cliente." onRetry={retry} />}
    </>
  );
}

function ClientInfo({ client }: { client: Client }) {
  const [tab, setTab] = useState<ClientTab>("Información");
  const [eventsKey, setEventsKey] = useState(0);

  return (
    <>
      <PageHeader
        title={client.name}
        breadcrumb={[CLIENTS_CRUMB, { label: client.name }]}
        subtitle={client.industry}
        actions={
          <>
            <DeleteClientButton clientId={client.id} clientName={client.name} />
            <ButtonLink variant="secondary" href={`/clients/${client.id}/edit`}>
              Editar
            </ButtonLink>
            <ScheduleEventButton link={{ type: "Client", id: client.id }} onSaved={() => setEventsKey((k) => k + 1)} />
            <ButtonLink icon="plus" href={`/clients/${client.id}/projects/new`}>
              Nuevo proyecto
            </ButtonLink>
          </>
        }
      />

      <div className="flex flex-col gap-6">
        <Tabs tabs={TABS} active={tab} onChange={setTab} label="Secciones del cliente" idPrefix="client" />
        <div role="tabpanel" id={tabPanelId("client", TABS, tab)} aria-label={tab} className="flex flex-col gap-6">
          {tab === "Información" ? (
            <ClientData client={client} />
          ) : (
            <div className="max-w-[720px]">
              <EventList
                link={{ type: "Client", id: client.id }}
                reloadKey={eventsKey}
                emptyTitle="Este cliente no tiene eventos"
                emptyDescription="Los eventos del cliente y de sus proyectos, etapas y tareas aparecen acá."
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/** "Información" tab: projects, contacts and notes. */
function ClientData({ client }: { client: Client }) {
  return (
    <>
      <section aria-labelledby="client-projects" className="flex flex-col gap-4">
        <SectionTitle id="client-projects">Proyectos</SectionTitle>
        <ClientProjectsList clientId={client.id} />
      </section>

      <section aria-labelledby="client-contacts" className="flex flex-col gap-4">
        <SectionTitle id="client-contacts">Personas de contacto</SectionTitle>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {client.contacts.map((contact) => (
            <li key={contact.id} className="flex flex-col gap-1 rounded-[10px] border border-line bg-white p-4 text-small">
              <p className="text-small-strong text-green">{contact.name}</p>
              <a href={`mailto:${contact.email}`} className="break-all text-secondary hover:text-green hover:underline">
                {contact.email}
              </a>
              <a
                href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}
                className="text-secondary hover:text-green hover:underline"
              >
                {contact.phone}
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="client-notes" className="flex flex-col gap-4">
        <SectionTitle id="client-notes">Notas</SectionTitle>
        <p className="text-small whitespace-pre-line text-green">{client.notes ?? "Sin notas."}</p>
      </section>
    </>
  );
}

export default function ClientPage() {
  return (
    <AppShell active="Clientes">
      {/* useParams needs a Suspense boundary because cacheComponents is enabled. */}
      <Suspense fallback={<Loading />}>
        <ClientDetail />
      </Suspense>
    </AppShell>
  );
}
