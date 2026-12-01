import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../services/apiError";
import { TasksSection } from "./TasksSection";

const apiFetch = vi.fn();

vi.mock("../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const task = (overrides: Record<string, unknown>) => ({
  id: "t1",
  stageId: null,
  name: "Wireframes",
  status: "InProgress",
  estimatedHours: 4,
  loggedHours: 0,
  createdAt: "2026-11-21T18:00:00Z",
  dueDate: "2027-03-01",
  hasDeliverable: true,
  tags: [{ id: "g1", name: "Web" }],
  ...overrides,
});

const STAGES = [
  { id: "s1", name: "Diseño", status: "Planning" as const },
  { id: "s2", name: "Desarrollo", status: "Planning" as const },
];

describe("TasksSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("lists the tasks of a project without stages, without grouping", async () => {
    apiFetch.mockResolvedValueOnce([task({})]);

    render(<TasksSection projectId="p1" stages={[]} />);

    expect(await screen.findByRole("link", { name: "Wireframes" })).toHaveAttribute(
      "href",
      "/projects/p1/tasks/t1",
    );
    expect(
      screen.getByText("En curso · Entrega: 01/03/2027 · 4 h estimadas / 0 h registradas · Con entregable"),
    ).toBeInTheDocument();
    expect(screen.getByText("Etiquetas: Web")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/projects/p1/tasks",
      expect.objectContaining({ headers: { Authorization: "Bearer jwt" } }),
    );
  });

  it("groups the tasks by stage in the stage order", async () => {
    apiFetch.mockResolvedValueOnce([
      task({ id: "t1", name: "Landing", stageId: "s2" }),
      task({ id: "t2", name: "Wireframes", stageId: "s1", dueDate: null, estimatedHours: null }),
    ]);

    render(<TasksSection projectId="p1" stages={STAGES} />);

    const headings = await screen.findAllByRole("heading", { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual(["Diseño", "Desarrollo"]);
    expect(within(headings[0].parentElement!).getByRole("link", { name: "Wireframes" })).toBeInTheDocument();
    expect(within(headings[1].parentElement!).getByRole("link", { name: "Landing" })).toBeInTheDocument();
    expect(screen.getByText(/Entrega: sin fecha · Sin estimar/)).toBeInTheDocument();
  });

  it("lists a stage's tasks from the stage endpoint", async () => {
    apiFetch.mockResolvedValueOnce([task({ stageId: "s1" })]);

    render(<TasksSection projectId="p1" stages={STAGES} stageId="s1" />);

    expect(await screen.findByRole("link", { name: "Wireframes" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/stages/s1/tasks", expect.anything());
  });

  it("filters by status", async () => {
    apiFetch.mockResolvedValueOnce([task({})]).mockResolvedValueOnce([]);

    render(<TasksSection projectId="p1" stages={[]} />);
    await screen.findByRole("link", { name: "Wireframes" });

    await userEvent.selectOptions(screen.getByLabelText("Filtrar por estado"), "Bloqueado");

    expect(await screen.findByText("No hay tareas con ese estado.")).toBeInTheDocument();
    expect(apiFetch).toHaveBeenLastCalledWith("/api/projects/p1/tasks?status=Blocked", expect.anything());
  });

  it("shows an empty state with access to create a task", async () => {
    apiFetch.mockResolvedValueOnce([]);

    render(<TasksSection projectId="p1" stages={STAGES} stageId="s2" />);

    expect(await screen.findByText("Todavía no hay tareas.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Crear una tarea" })).toHaveAttribute(
      "href",
      "/projects/p1/tasks/new?stageId=s2",
    );
  });

  it("shows the loading state and then an error", async () => {
    apiFetch.mockRejectedValueOnce(new ApiError(500, null));

    render(<TasksSection projectId="p1" stages={[]} />);

    expect(screen.getByText("Cargando tareas…")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar las tareas.");
  });
});
