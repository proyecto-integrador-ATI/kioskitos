import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../services/apiError";
import { setNotice, takeNotice } from "../../../services/notice";
import ProjectPage from "./page";

const replace = vi.fn();
const router = { replace }; // stable reference, like Next's real router
const apiFetch = vi.fn();
let searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ id: "p1" }),
  useSearchParams: () => searchParams,
}));
vi.mock("../../../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const PROJECT = {
  id: "p1",
  clientId: "c1",
  name: "Website",
  description: "Corporate site",
  objectives: null,
  scope: null,
  status: "Planning",
  hasStages: false,
  createdAt: "2026-11-21T18:00:00Z",
  dueDate: "2027-03-01",
  tags: [
    { id: "t1", name: "Branding" },
    { id: "t2", name: "Web" },
  ],
  stages: [],
};

describe("ProjectPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The project comes from each test's mockResolvedValueOnce; the task list after it is empty.
    apiFetch.mockResolvedValue([]);
    localStorage.clear();
    searchParams = new URLSearchParams();
    takeNotice();
  });

  it("links back to all projects when opened from the projects list", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    searchParams = new URLSearchParams("from=projects");
    apiFetch.mockResolvedValueOnce(PROJECT);

    render(<ProjectPage />);

    expect(await screen.findByRole("link", { name: /Volver/ })).toHaveAttribute("href", "/projects");
    expect(screen.getByRole("link", { name: /Volver/ })).toHaveTextContent("Volver a todos los proyectos");
  });

  it("redirects to login when there is no session", () => {
    render(<ProjectPage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("shows the project detail", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    apiFetch.mockResolvedValueOnce(PROJECT);

    render(<ProjectPage />);

    expect(await screen.findByRole("heading", { name: "Website" })).toBeInTheDocument();
    expect(screen.getByText("Planificación", { selector: "dd" })).toBeInTheDocument();
    expect(screen.getByText("01/03/2027")).toBeInTheDocument();
    expect(screen.getByText("Branding, Web")).toBeInTheDocument();
    expect(screen.getByText("Corporate site")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Volver/ })).toHaveAttribute("href", "/clients/c1/projects");
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/projects/p1",
      expect.objectContaining({ headers: { Authorization: "Bearer jwt" } }),
    );
  });

  it("shows the stages in order with their status", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    apiFetch.mockResolvedValueOnce({
      ...PROJECT,
      hasStages: true,
      stages: [
        { id: "s1", name: "Diseño", status: "Finished" },
        { id: "s2", name: "Desarrollo", status: "Planning" },
      ],
    });

    render(<ProjectPage />);

    const items = await screen.findAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "Diseño (Finalizado) + Tarea",
      "Desarrollo (Planificación) + Tarea",
    ]);
    expect(screen.getByRole("link", { name: "Nueva tarea en Desarrollo" })).toHaveAttribute(
      "href",
      "/projects/p1/tasks/new?stageId=s2",
    );
    expect(screen.getByRole("link", { name: "Diseño" })).toHaveAttribute("href", "/projects/p1/stages/s1");
  });

  it("shows the project's tasks section", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    apiFetch.mockResolvedValueOnce(PROJECT);

    render(<ProjectPage />);

    expect(await screen.findByRole("heading", { name: "Tareas" })).toBeInTheDocument();
    expect(await screen.findByText("Todavía no hay tareas.")).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/tasks", expect.anything());
  });

  it("shows an error when the project does not exist", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    apiFetch.mockRejectedValueOnce(new ApiError(404, null));

    render(<ProjectPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("El proyecto no existe.");
  });

  it("links to create a task and shows the notice left by the new task page", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    setNotice('Creamos la tarea "Wireframes".');
    apiFetch.mockResolvedValueOnce(PROJECT);

    render(<ProjectPage />);

    expect(await screen.findByRole("status")).toHaveTextContent('Creamos la tarea "Wireframes".');
    expect(screen.getByRole("link", { name: "Nueva tarea" })).toHaveAttribute("href", "/projects/p1/tasks/new");
  });
});
