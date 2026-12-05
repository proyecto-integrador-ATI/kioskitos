"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "../../components/AppShell";
import { ButtonLink } from "../../components/Button";
import { ClientRow, ClientRowHeader } from "../../components/ClientRow";
import { EmptyState, LoadError, Loading, Notice } from "../../components/Feedback";
import { TextInput } from "../../components/Field";
import { PageHeader } from "../../components/PageHeader";
import { getToken } from "../../services/auth";
import { listClients, type ClientSummary } from "../../services/clients";
import { takeNotice } from "../../services/notice";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; clients: ClientSummary[] }
  | { kind: "error" };

const normalize = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export default function ClientsPage() {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [notice, setNoticeMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  // cacheComponents hides this page instead of unmounting it, and the effect runs again
  // every time it becomes visible: that refetch is what shows clients registered or deleted meanwhile.
  // The previous list stays on screen while it reloads.
  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    let current = true;
    listClients()
      .then((clients) => {
        if (!current) return;
        setState({ kind: "loaded", clients });
        setNoticeMessage(takeNotice());
      })
      .catch(() => {
        if (!current) return;
        setState({ kind: "error" });
        setNoticeMessage(takeNotice());
      });
    return () => {
      current = false;
    };
  }, [router, attempt]);

  function retry() {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }

  const query = normalize(search.trim());
  const visible =
    state.kind === "loaded"
      ? state.clients.filter(
          (c) => !query || normalize(c.name).includes(query) || normalize(c.primaryContact?.name ?? "").includes(query),
        )
      : [];

  return (
    <AppShell active="Clientes">
      <PageHeader
        title="Clientes"
        actions={
          <ButtonLink href="/clients/new" icon="plus">
            Nuevo cliente
          </ButtonLink>
        }
      />

      {notice && <Notice>{notice}</Notice>}

      {state.kind === "loading" && <Loading>Cargando clientes…</Loading>}
      {state.kind === "error" && <LoadError message="No pudimos cargar los clientes." onRetry={retry} />}

      {state.kind === "loaded" && state.clients.length === 0 && (
        <EmptyState
          title="Todavía no registraste clientes."
          description="Registrá tu primer cliente para empezar a organizar sus proyectos."
          action={
            <ButtonLink href="/clients/new" variant="secondary">
              Registrar cliente
            </ButtonLink>
          }
        />
      )}

      {state.kind === "loaded" && state.clients.length > 0 && (
        <div className="flex flex-col gap-4">
          <div className="w-full max-w-[320px]">
            <label htmlFor="client-search" className="sr-only">
              Buscar
            </label>
            <TextInput
              id="client-search"
              type="search"
              placeholder="Buscá por cliente o contacto"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {visible.length > 0 ? (
            <div>
              <ClientRowHeader />
              <ul className="border-t border-line">
                {visible.map((client) => (
                  <ClientRow
                    key={client.id}
                    href={`/clients/${client.id}`}
                    name={client.name}
                    industry={client.industry}
                    contact={client.primaryContact}
                  />
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-small text-secondary">No hay clientes que coincidan con la búsqueda.</p>
          )}
        </div>
      )}
    </AppShell>
  );
}
