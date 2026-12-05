import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import StagePage from "./page";

const replace = vi.fn();
const router = { replace };
const apiFetch = vi.fn();
let params = { id: "p1", stageId: "s2" };

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => params,
}));
vi.mock("../../../../../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const TASK = {
  id: "t1",
  stageId: "s2",
  name: "Landing",
  status: "Planning",
  estimatedHours: null,
  loggedHours: 0,
  createdAt: "",
  dueDate: null,
  hasDeliverable: false,
  tags: [],
};

const PROJECT = {
  id: "p1",
  clientId: "c1",
  name: "Website",
  description: null,
  objectives: null,
  scope: null,
  status: "Planning",
  hasStages: true,
  createdAt: "2026-11-21T18:00:00Z",
  dueDate: null,
  tags: [],
  stages: [
    { id: "s1", name: "Diseño", status: "Finished", taskCount: 0 },
    { id: "s2", name: "Desarrollo", status: "InProgress", estimatedHours: 6, taskCount: 1 },
  ],
};

describe("StagePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    params = { id: "p1", stageId: "s2" };
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("redirects to login when there is no session", () => {
    localStorage.clear();
    render(<StagePage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("shows the stage with its tasks and a link to create one in it", async () => {
    apiFetch
      .mockResolvedValueOnce(PROJECT)
      .mockResolvedValueOnce([TASK]);

    render(<StagePage />);

    expect(await screen.findByRole("heading", { level: 1, name: "Desarrollo" })).toBeInTheDocument();
    expect(screen.getByText("En curso", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("1 tarea · 6 h estimadas")).toBeInTheDocument();
    const breadcrumb = within(screen.getByRole("navigation", { name: "Ruta" }));
    expect(breadcrumb.getByRole("link", { name: "Website" })).toHaveAttribute("href", "/projects/p1");
    expect(await screen.findByRole("button", { name: "Landing" })).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/stages/s2/tasks", expect.anything());

    await userEvent.click(screen.getByRole("button", { name: "Nueva tarea" }));
    const dialog = within(screen.getByRole("dialog", { name: "Nueva tarea" }));
    expect(dialog.getByLabelText("Etapa")).toHaveValue("s2");
  });

  it("bumps the task count when a task is created in the stage", async () => {
    apiFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === "POST") return Promise.resolve({ ...TASK, id: "t2", name: "Footer" });
      if (url === "/api/projects/p1") return Promise.resolve(PROJECT);
      return Promise.resolve([TASK]);
    });

    render(<StagePage />);

    expect(await screen.findByText("1 tarea · 6 h estimadas")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Nueva tarea" }));
    const dialog = within(screen.getByRole("dialog", { name: "Nueva tarea" }));
    await userEvent.type(dialog.getByLabelText("Nombre"), "Footer");
    await userEvent.click(dialog.getByRole("button", { name: "Crear tarea" }));

    expect(await screen.findByText("2 tareas · 6 h estimadas")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Creamos la tarea «Footer».");
  });

  it("shows an error when the stage is not in the project", async () => {
    params = { id: "p1", stageId: "unknown" };
    apiFetch.mockResolvedValueOnce(PROJECT);

    render(<StagePage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("La etapa no existe.");
  });
});
