import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setNotice } from "../../../../../services/notice";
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
    { id: "s1", name: "Diseño", status: "Finished" },
    { id: "s2", name: "Desarrollo", status: "InProgress" },
  ],
};

const LANDING = {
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

const LANDING_DETAIL = {
  ...LANDING,
  projectId: "p1",
  description: null,
  comments: null,
  updatedAt: "",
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
      .mockResolvedValueOnce([
        {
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
        },
      ]);

    render(<StagePage />);

    expect(await screen.findByRole("heading", { level: 1, name: "Desarrollo" })).toBeInTheDocument();
    expect(screen.getByText("En curso", { selector: "span" })).toBeInTheDocument();
    const breadcrumb = within(screen.getByRole("navigation", { name: "Ruta" }));
    expect(breadcrumb.getByRole("link", { name: "Website" })).toHaveAttribute("href", "/projects/p1");
    expect(await screen.findByRole("button", { name: "Landing" })).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/stages/s2/tasks", expect.anything());

    await userEvent.click(screen.getByRole("button", { name: "Nueva tarea" }));
    const dialog = within(screen.getByRole("dialog", { name: "Nueva tarea" }));
    expect(dialog.getByLabelText("Etapa")).toHaveValue("s2");
  });

  it("shows the notice left by the task page after deleting a task", async () => {
    apiFetch.mockResolvedValueOnce(PROJECT).mockResolvedValueOnce([]);
    setNotice("Eliminamos la tarea «Landing».");

    render(<StagePage />);

    expect(await screen.findByText("Eliminamos la tarea «Landing».")).toHaveAttribute("role", "status");
  });

  it("closes the panel, reloads the tasks and confirms after deleting from the panel", async () => {
    let deleted = false;
    apiFetch.mockImplementation((path: string, init?: { method?: string }) => {
      if (init?.method === "DELETE") {
        deleted = true;
        return Promise.resolve(undefined);
      }
      if (path.includes("/stages/s2/tasks")) return Promise.resolve(deleted ? [] : [LANDING]);
      if (path.includes("/tasks/t1")) return Promise.resolve(LANDING_DETAIL);
      return Promise.resolve(PROJECT);
    });
    render(<StagePage />);

    await userEvent.click(await screen.findByRole("button", { name: "Landing" }));
    const panel = within(await screen.findByRole("complementary", { name: "Detalle de la tarea" }));
    await userEvent.click(await panel.findByRole("button", { name: "Eliminar tarea" }));
    await userEvent.click(screen.getByRole("button", { name: "Sí, eliminar" }));

    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/tasks/t1", expect.objectContaining({ method: "DELETE" }));
    expect(await screen.findByText("Eliminamos la tarea «Landing».")).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "Detalle de la tarea" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Landing" })).not.toBeInTheDocument();
  });

  it("closes only the delete confirmation on Escape, and keeps it while deleting", async () => {
    apiFetch.mockImplementation((path: string, init?: { method?: string }) => {
      if (init?.method === "DELETE") return new Promise(() => {});
      if (path.includes("/stages/s2/tasks")) return Promise.resolve([LANDING]);
      if (path.includes("/tasks/t1")) return Promise.resolve(LANDING_DETAIL);
      return Promise.resolve(PROJECT);
    });
    render(<StagePage />);

    await userEvent.click(await screen.findByRole("button", { name: "Landing" }));
    const panel = within(await screen.findByRole("complementary", { name: "Detalle de la tarea" }));
    await userEvent.click(await panel.findByRole("button", { name: "Eliminar tarea" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Detalle de la tarea" })).toBeInTheDocument();

    await userEvent.click(panel.getByRole("button", { name: "Eliminar tarea" }));
    await userEvent.click(screen.getByRole("button", { name: "Sí, eliminar" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Detalle de la tarea" })).toBeInTheDocument();
  });

  it("shows an error when the stage is not in the project", async () => {
    params = { id: "p1", stageId: "unknown" };
    apiFetch.mockResolvedValueOnce(PROJECT);

    render(<StagePage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("La etapa no existe.");
  });
});
