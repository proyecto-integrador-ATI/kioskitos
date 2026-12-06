"use client";

import { useEffect, useState } from "react";
import { ApiError } from "../services/apiError";
import { listClientProjects, type ProjectSummary } from "../services/projects";
import { LoadError, Loading } from "./Feedback";
import { ProjectRow } from "./ProjectRow";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; projects: ProjectSummary[] }
  | { kind: "error"; message: string };

/** Projects of a client as Figma "ProjectRow"s, without the client column. */
export function ClientProjectsList({ clientId }: { clientId: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    listClientProjects(clientId)
      .then((projects) => setState({ kind: "loaded", projects }))
      .catch((e) =>
        setState({
          kind: "error",
          message:
            e instanceof ApiError && e.status === 404
              ? "El cliente no existe."
              : "No pudimos cargar los proyectos.",
        }),
      );
  }, [clientId]);

  if (state.kind === "loading") return <Loading>Cargando proyectos…</Loading>;
  if (state.kind === "error") return <LoadError message={state.message} />;
  if (state.projects.length === 0) {
    return <p className="text-small text-secondary">Este cliente todavía no tiene proyectos.</p>;
  }

  return (
    <ul>
      {state.projects.map((p) => (
        <ProjectRow
          key={p.id}
          href={`/projects/${p.id}`}
          name={p.name}
          dueDate={p.dueDate}
          status={p.status}
          tags={p.tags}
        />
      ))}
    </ul>
  );
}
