import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../services/apiError";
import type { Stage } from "../services/projects";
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
  priority: "Medium",
  createdAt: "2026-11-21T18:00:00Z",
  dueDate: "2027-03-01",
  hasDeliverable: true,
  tags: [{ id: "g1", name: "Web" }],
  ...overrides,
});

const stage = (overrides: Pick<Stage, "id" | "name" | "position">): Stage => ({
  description: null,
  status: "Planning",
  estimatedHours: null,
  dueDate: null,
  hasDeliverable: false,
  taskCount: 0,
  ...overrides,
});

const STAGES = [
  stage({ id: "s1", name: "Diseño", position: 0 }),
  stage({ id: "s2", name: "Desarrollo", position: 1 }),
];

const onOpenTask = vi.fn();
const onAddTask = vi.fn();
const handlers = { onOpenTask, onAddTask };

describe("TasksSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("lists the tasks of a project without stages as post-its, without grouping", async () => {
    apiFetch.mockResolvedValueOnce([task({})]);

    render(<TasksSection projectId="p1" stages={[]} {...handlers} />);

    expect(await screen.findByRole("button", { name: "Wireframes" })).toBeInTheDocument();
    expect(screen.getByText("1 mar")).toBeInTheDocument();
    expect(screen.getByText("4 h · Con entregable")).toBeInTheDocument();
    expect(screen.getByText("Media")).toHaveTextContent("Prioridad Media"); // compact, with a hidden prefix
    expect(screen.getByLabelText("Estado de Wireframes")).toHaveValue("InProgress");
    expect(screen.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/projects/p1/tasks",
      expect.objectContaining({ headers: { Authorization: "Bearer jwt" } }),
    );
  });

  it("opens a task when its post-it is clicked", async () => {
    apiFetch.mockResolvedValueOnce([task({})]);

    render(<TasksSection projectId="p1" stages={[]} {...handlers} />);
    await userEvent.click(await screen.findByRole("button", { name: "Wireframes" }));

    expect(onOpenTask).toHaveBeenCalledWith("t1");
  });

  it("marks the open task as selected", async () => {
    apiFetch.mockResolvedValueOnce([task({})]);

    render(<TasksSection projectId="p1" stages={[]} selectedTaskId="t1" {...handlers} />);

    expect(await screen.findByRole("button", { name: "Wireframes" })).toHaveAttribute("aria-pressed", "true");
  });

  it("groups the tasks by stage in the stage order", async () => {
    apiFetch.mockResolvedValueOnce([
      task({ id: "t1", name: "Landing", stageId: "s2" }),
      task({ id: "t2", name: "Wireframes", stageId: "s1", dueDate: null, estimatedHours: null, hasDeliverable: false }),
    ]);

    render(<TasksSection projectId="p1" stages={STAGES} {...handlers} />);

    const headings = await screen.findAllByRole("heading", { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual(["Diseño", "Desarrollo"]);
    expect(screen.getByRole("link", { name: "Diseño" })).toHaveAttribute("href", "/projects/p1/stages/s1");
    const groups = headings.map((h) => h.closest("div.flex-col") as HTMLElement);
    expect(within(groups[0]).getByRole("button", { name: "Wireframes" })).toBeInTheDocument();
    expect(within(groups[1]).getByRole("button", { name: "Landing" })).toBeInTheDocument();
    expect(screen.getByText("Sin fecha")).toBeInTheDocument();
    expect(screen.getByText("Sin estimar")).toBeInTheDocument();
  });

  it("collapses a stage and creates a task in it", async () => {
    apiFetch.mockResolvedValueOnce([task({ stageId: "s1" })]);

    render(<TasksSection projectId="p1" stages={STAGES} {...handlers} />);
    await screen.findByRole("button", { name: "Wireframes" });

    await userEvent.click(screen.getByRole("button", { name: "Plegar la etapa Diseño" }));
    expect(screen.queryByRole("button", { name: "Wireframes" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desplegar la etapa Diseño" })).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(screen.getByRole("button", { name: "Nueva tarea en Desarrollo" }));
    expect(onAddTask).toHaveBeenCalledWith("s2");
  });

  it("lists a stage's tasks from the stage endpoint", async () => {
    apiFetch.mockResolvedValueOnce([task({ stageId: "s1" })]);

    render(<TasksSection projectId="p1" stages={STAGES} stageId="s1" {...handlers} />);

    expect(await screen.findByRole("button", { name: "Wireframes" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/stages/s1/tasks", expect.anything());
  });

  it("filters by status", async () => {
    apiFetch.mockResolvedValueOnce([task({})]).mockResolvedValueOnce([]);

    render(<TasksSection projectId="p1" stages={[]} {...handlers} />);
    await screen.findByRole("button", { name: "Wireframes" });

    await userEvent.selectOptions(screen.getByLabelText("Filtrar por estado"), "Bloqueado");

    expect(await screen.findByText("No hay tareas con ese estado.")).toBeInTheDocument();
    expect(apiFetch).toHaveBeenLastCalledWith("/api/projects/p1/tasks?status=Blocked", expect.anything());
  });

  it("shows an empty state with access to create a task", async () => {
    apiFetch.mockResolvedValueOnce([]);

    render(<TasksSection projectId="p1" stages={STAGES} stageId="s2" {...handlers} />);

    expect(await screen.findByText("Todavía no hay tareas.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Crear una tarea" }));
    expect(onAddTask).toHaveBeenCalledWith("s2");
  });

  it("changes the status from the post-it without opening the task", async () => {
    apiFetch.mockResolvedValueOnce([task({})]).mockResolvedValueOnce(task({ status: "Finished" }));

    render(<TasksSection projectId="p1" stages={[]} {...handlers} />);
    const select = await screen.findByLabelText("Estado de Wireframes");

    await userEvent.selectOptions(select, "Finished");

    expect(apiFetch).toHaveBeenLastCalledWith(
      "/api/projects/p1/tasks/t1/status",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "Finished" }) }),
    );
    expect(select).toHaveValue("Finished");
    expect(onOpenTask).not.toHaveBeenCalled();
  });

  it("drops a task from a filtered list when its new status no longer matches", async () => {
    apiFetch
      .mockResolvedValueOnce([task({})])
      .mockResolvedValueOnce([task({})])
      .mockResolvedValueOnce(task({ status: "Blocked" }));

    render(<TasksSection projectId="p1" stages={[]} {...handlers} />);
    await screen.findByRole("button", { name: "Wireframes" });
    await userEvent.selectOptions(screen.getByLabelText("Filtrar por estado"), "InProgress");
    await userEvent.selectOptions(await screen.findByLabelText("Estado de Wireframes"), "Blocked");

    expect(await screen.findByText("No hay tareas con ese estado.")).toBeInTheDocument();
  });

  it("keeps the saved status and shows an error when the quick change fails", async () => {
    apiFetch.mockResolvedValueOnce([task({})]).mockRejectedValueOnce(new ApiError(500, null));

    render(<TasksSection projectId="p1" stages={[]} {...handlers} />);
    const select = await screen.findByLabelText("Estado de Wireframes");

    await userEvent.selectOptions(select, "Blocked");

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cambiar el estado.");
    expect(select).toHaveValue("InProgress");
  });

  it("shows the loading state and then an error", async () => {
    apiFetch.mockRejectedValueOnce(new ApiError(500, null));

    render(<TasksSection projectId="p1" stages={[]} {...handlers} />);

    expect(screen.getByText("Cargando tareas…")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar las tareas.");
  });
});
