import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../../../services/apiError";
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

const TASK = {
  id: "t1",
  stageId: "s2",
  name: "Landing",
  status: "Planning",
  estimatedHours: null,
  loggedHours: 0,
  priority: "Medium",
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

const LANDING = {
  id: "t1",
  stageId: "s2",
  name: "Landing",
  status: "Planning",
  estimatedHours: null,
  loggedHours: 0,
  priority: "Medium",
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
  plannings: [],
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
    apiFetch.mockImplementation((path: string) =>
      Promise.resolve(path.startsWith("/api/events") ? [] : path.endsWith("/tasks") ? [TASK] : PROJECT),
    );

    render(<StagePage />);

    expect(await screen.findByRole("heading", { level: 1, name: "Desarrollo" })).toBeInTheDocument();
    expect(screen.getByText("En curso", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("1 tarea · 6 h estimadas")).toBeInTheDocument();
    const breadcrumb = within(screen.getByRole("navigation", { name: "Ruta" }));
    expect(breadcrumb.getByRole("link", { name: "Website" })).toHaveAttribute("href", "/projects/p1");
    expect(await screen.findByRole("button", { name: "Landing" })).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/stages/s2/tasks", expect.anything());
    expect(await screen.findByText("Esta etapa no tiene eventos")).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/events?linkType=Stage&linkId=s2", expect.anything());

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
      if (path.startsWith("/api/events")) return Promise.resolve([]);
      if (path.includes("/stages/s2/tasks")) return Promise.resolve(deleted ? [] : [LANDING]);
      if (path.includes("/tasks/t1")) return Promise.resolve(LANDING_DETAIL);
      return Promise.resolve(PROJECT);
    });
    render(<StagePage />);

    expect(await screen.findByText("1 tarea · 6 h estimadas")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Landing" }));
    const panel = within(await screen.findByRole("complementary", { name: "Detalle de la tarea" }));
    await userEvent.click(await panel.findByRole("button", { name: "Eliminar tarea" }));
    await userEvent.click(screen.getByRole("button", { name: "Sí, eliminar" }));

    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/tasks/t1", expect.objectContaining({ method: "DELETE" }));
    expect(await screen.findByText("Eliminamos la tarea «Landing».")).toBeInTheDocument();
    expect(screen.getByText("0 tareas · 6 h estimadas")).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "Detalle de la tarea" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Landing" })).not.toBeInTheDocument();
  });

  it("closes only the delete confirmation on Escape, and keeps it while deleting", async () => {
    apiFetch.mockImplementation((path: string, init?: { method?: string }) => {
      if (init?.method === "DELETE") return new Promise(() => {});
      if (path.startsWith("/api/events")) return Promise.resolve([]);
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

  it("bumps the task count when a task is created in the stage", async () => {
    apiFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === "POST") return Promise.resolve({ ...TASK, id: "t2", name: "Footer" });
      if (url === "/api/projects/p1") return Promise.resolve(PROJECT);
      if (url.startsWith("/api/events")) return Promise.resolve([]);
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
  function mockApi(put: () => Promise<unknown> = () => Promise.reject(new Error("unexpected PUT"))) {
    apiFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === "PUT") return put();
      if (init?.method === "DELETE") return Promise.resolve(undefined);
      if (url === "/api/projects/p1") return Promise.resolve(PROJECT);
      if (url === "/api/stage-names") return Promise.resolve([{ id: "n1", name: "Diseño" }, { id: "n2", name: "Desarrollo" }]);
      if (url.startsWith("/api/events")) return Promise.resolve([]);
      return Promise.resolve([TASK]);
    });
  }

  const putBody = () => JSON.parse(apiFetch.mock.calls.find(([, init]) => init?.method === "PUT")![1].body);

  it("edits the stage from a dialog filled with its data and shows the changes", async () => {
    mockApi(() =>
      Promise.resolve({
        id: "s2",
        name: "Testing",
        position: 1,
        description: "Pruebas finales",
        status: "InReview",
        estimatedHours: 10,
        dueDate: null,
        hasDeliverable: false,
        taskCount: 1,
      }),
    );

    render(<StagePage />);

    await userEvent.click(await screen.findByRole("button", { name: "Editar etapa" }));
    const dialog = within(screen.getByRole("dialog", { name: "Editar etapa" }));
    const type = dialog.getByRole("combobox", { name: "Tipo de etapa" });
    expect(type).toHaveValue("Desarrollo");
    expect(dialog.getByLabelText("Estado")).toHaveValue("InProgress");
    expect(dialog.getByLabelText("Horas estimadas (opcional)")).toHaveValue("6");

    // The type of the other stage cannot be picked.
    await userEvent.clear(type);
    expect(
      await dialog.findByRole("option", { name: "Diseño (ya está en el proyecto)" }),
    ).toHaveAttribute("aria-disabled", "true");

    await userEvent.type(type, "Testing");
    await userEvent.click(dialog.getByRole("option", { name: "Crear «Testing»" }));
    await userEvent.type(dialog.getByLabelText("Descripción (opcional)"), "Pruebas finales");
    await userEvent.selectOptions(dialog.getByLabelText("Estado"), "InReview");
    await userEvent.clear(dialog.getByLabelText("Horas estimadas (opcional)"));
    await userEvent.type(dialog.getByLabelText("Horas estimadas (opcional)"), "10");
    await userEvent.click(dialog.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Guardamos los cambios de la etapa «Testing».");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Testing" })).toBeInTheDocument();
    expect(screen.getByText("En revisión", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("1 tarea · 10 h estimadas")).toBeInTheDocument();
    expect(screen.getByText("Pruebas finales")).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/projects/p1/stages/s2",
      expect.objectContaining({ method: "PUT" }),
    );
    expect(putBody()).toEqual({
      stageName: "Testing",
      description: "Pruebas finales",
      status: "InReview",
      estimatedHours: 10,
      hasDeliverable: false,
    });
  });

  it("shows the backend error in the dialog and keeps what the user typed", async () => {
    mockApi(() => Promise.reject(new ApiError(409, { status: 409, errorCode: "stage_already_exists" })));

    render(<StagePage />);

    await userEvent.click(await screen.findByRole("button", { name: "Editar etapa" }));
    const dialog = within(screen.getByRole("dialog", { name: "Editar etapa" }));
    await userEvent.type(dialog.getByLabelText("Descripción (opcional)"), "Nueva descripción");
    await userEvent.click(dialog.getByRole("button", { name: "Guardar cambios" }));

    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "El proyecto ya tiene otra etapa de ese tipo. Elegí otro.",
    );
    expect(dialog.getByLabelText("Descripción (opcional)")).toHaveValue("Nueva descripción");
    expect(screen.getByRole("heading", { level: 1, name: "Desarrollo" })).toBeInTheDocument();
  });

  it("deletes the stage after confirming with its task count and goes back to the project", async () => {
    mockApi();

    render(<StagePage />);

    await userEvent.click(await screen.findByRole("button", { name: "Eliminar etapa" }));
    const dialog = within(screen.getByRole("dialog", { name: "¿Eliminar la etapa «Desarrollo»?" }));
    expect(dialog.getByText("Se eliminará también su tarea. Esta acción no se puede deshacer.")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Sí, eliminar" }));

    expect(apiFetch).toHaveBeenCalledWith(
      "/api/projects/p1/stages/s2",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(replace).toHaveBeenCalledWith("/projects/p1");
  });

  it("closes the dialog without saving when the user cancels", async () => {
    mockApi();

    render(<StagePage />);

    await userEvent.click(await screen.findByRole("button", { name: "Editar etapa" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalledWith("/api/projects/p1/stages/s2", expect.anything());
  });
});
