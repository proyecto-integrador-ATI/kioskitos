"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "../../components/AppShell";
import { ButtonLink } from "../../components/Button";
import { EmptyState, LoadError, Loading } from "../../components/Feedback";
import { Select, TextInput } from "../../components/Field";
import { PageHeader } from "../../components/PageHeader";
import { ProjectRow, ProjectRowHeader } from "../../components/ProjectRow";
import { getToken } from "../../services/auth";
import { listClients } from "../../services/clients";
import { listProjects, STATUS_LABELS, type ProjectListItem, type ProjectStatus } from "../../services/projects";

type State =
  | { kind: "loading" }
  // hasClients is only checked when there are no projects, to pick the empty state.
  | { kind: "loaded"; projects: ProjectListItem[]; hasClients: boolean }
  | { kind: "error" };

/** "active" hides finished and discarded projects; "" shows every project. */
type StatusFilter = "active" | "" | ProjectStatus;

const STATUSES = Object.keys(STATUS_LABELS) as ProjectStatus[];

const normalize = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const matchesStatus = (status: ProjectStatus, filter: StatusFilter) =>
  filter === "" ? true : filter === "active" ? status !== "Finished" && status !== "Discarded" : status === filter;

export default function ProjectsPage() {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const [clientId, setClientId] = useState("");
  const [status, setStatus] = useState<StatusFilter>("active");

  // cacheComponents hides this page instead of unmounting it, and the effect runs again
  // every time it becomes visible: that refetch is what shows projects created meanwhile.
  // The previous list stays on screen while it reloads.
  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    let current = true;
    listProjects()
      .then(async (projects) => {
        // Every project belongs to a client, so with no clients the first step is registering one.
        // If that check fails, fall back to inviting to create a project.
        const hasClients =
          projects.length > 0 ||
          (await listClients()
            .then((clients) => clients.length > 0)
            .catch(() => true));
        if (current) setState({ kind: "loaded", projects, hasClients });
      })
      .catch(() => current && setState({ kind: "error" }));
    return () => {
      current = false;
    };
  }, [router, attempt]);

  function retry() {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }

  const projects = state.kind === "loaded" ? state.projects : [];
  // Clients that have projects, in alphabetical order, for the client filter.
  const clients = [...new Map(projects.map((p) => [p.clientId, p.clientName])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1], "es"),
  );
  const query = normalize(search.trim());
  const visible = projects.filter(
    (p) =>
      (!query || normalize(p.name).includes(query)) &&
      (!clientId || p.clientId === clientId) &&
      matchesStatus(p.status, status),
  );

  return (
    <AppShell active="Proyectos">
      <PageHeader
        title="Proyectos"
        actions={
          // Without clients a project can't be created yet: the empty state's "Registrar cliente" is the only action.
          !(state.kind === "loaded" && !state.hasClients) && (
            <ButtonLink href="/projects/new" icon="plus">
              Nuevo proyecto
            </ButtonLink>
          )
        }
      />

      {state.kind === "loading" && <Loading>Cargando proyectos…</Loading>}
      {state.kind === "error" && <LoadError message="No pudimos cargar los proyectos." onRetry={retry} />}

      {state.kind === "loaded" && projects.length === 0 && !state.hasClients && (
        <EmptyState
          title="Todavía no tenés proyectos."
          description="Cada proyecto pertenece a un cliente: empezá registrando el primero."
          action={
            <ButtonLink href="/clients/new" variant="secondary">
              Registrar cliente
            </ButtonLink>
          }
        />
      )}

      {state.kind === "loaded" && projects.length === 0 && state.hasClients && (
        <EmptyState
          title="Todavía no tenés proyectos."
          description="Creá tu primer proyecto para empezar a organizar tu trabajo."
          action={
            <ButtonLink href="/projects/new" variant="secondary">
              Crear proyecto
            </ButtonLink>
          }
        />
      )}

      {state.kind === "loaded" && projects.length > 0 && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-[280px]">
              <label htmlFor="project-search" className="sr-only">
                Buscar
              </label>
              <TextInput
                id="project-search"
                type="search"
                placeholder="Buscá un proyecto"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="w-full sm:w-[200px]">
              <label htmlFor="project-client" className="sr-only">
                Cliente
              </label>
              <Select id="project-client" value={clientId} onChange={(e) => setClientId(e.target.value)}>
                <option value="">Todos los clientes</option>
                {clients.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-full sm:w-[180px]">
              <label htmlFor="project-status" className="sr-only">
                Estado
              </label>
              <Select id="project-status" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
                <option value="active">Activos</option>
                <option value="">Todos los estados</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {visible.length > 0 ? (
            <div>
              <ProjectRowHeader />
              <ul className="border-t border-line">
                {visible.map((p) => (
                  <ProjectRow
                    key={p.id}
                    href={`/projects/${p.id}?from=projects`}
                    name={p.name}
                    dueDate={p.dueDate}
                    status={p.status}
                    tags={p.tags}
                    client={{ name: p.clientName, href: `/clients/${p.clientId}` }}
                  />
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-small text-secondary">No hay proyectos que coincidan con los filtros.</p>
          )}
        </div>
      )}
    </AppShell>
  );
}
