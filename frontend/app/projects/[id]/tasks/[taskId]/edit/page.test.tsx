import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../../../../services/apiError";
import { takeNotice } from "../../../../../../services/notice";
import EditTaskPage from "./page";

const push = vi.fn();
const replace = vi.fn();
const router = { push, replace }; // stable reference, like Next's real router
const apiFetch = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ id: "p1", taskId: "t1" }),
}));
vi.mock("../../../../../../services/api", () => ({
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
    { id: "s1", name: "Diseño", status: "Planning" },
    { id: "s2", name: "Desarrollo", status: "Planning" },
  ],
};

const TASK = {
  id: "t1",
  projectId: "p1",
  stageId: "s1",
  name: "Wireframes",
  description: "Home and contact",
  status: "InProgress",
  estimatedHours: 4,
  loggedHours: 2,
  priority: "Medium",
  createdAt: "2026-11-21T18:00:00Z",
  updatedAt: "2026-11-21T18:00:00Z",
  dueDate: "2027-03-01",
  hasDeliverable: true,
  comments: "Ask for the logo",
  tags: [{ id: "g1", name: "Web" }],
};

/** Answers the page's GETs and the PUT. */
function mockApi(project: object, update: () => Promise<unknown>) {
  apiFetch.mockImplementation((path: string, init?: RequestInit) => {
    if (path === "/api/projects/p1") return Promise.resolve(project);
    if (path === "/api/tags") return Promise.resolve([{ id: "g1", name: "Web" }]);
    if (path === "/api/projects/p1/tasks/t1" && init?.method === "PUT") return update();
    if (path === "/api/projects/p1/tasks/t1") return Promise.resolve(TASK);
    return Promise.reject(new Error(`unexpected ${path}`));
  });
}

const putBody = () => {
  const call = apiFetch.mock.calls.find(([, init]) => init?.method === "PUT");
  return JSON.parse(call![1].body as string);
};

describe("EditTaskPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    takeNotice();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("redirects to login when there is no session", () => {
    localStorage.clear();
    render(<EditTaskPage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("loads the form with the current data", async () => {
    mockApi(PROJECT, () => Promise.resolve(TASK));

    render(<EditTaskPage />);

    expect(await screen.findByLabelText("Nombre")).toHaveValue("Wireframes");
    expect(screen.getByLabelText("Etapa")).toHaveValue("s1");
    expect(screen.getByLabelText(/^Descripción/)).toHaveValue("Home and contact");
    expect(screen.getByLabelText("Estado")).toHaveValue("InProgress");
    expect(screen.getByLabelText(/^Horas estimadas/)).toHaveValue(4);
    expect(screen.getByLabelText(/^Entrega/)).toHaveValue("2027-03-01");
    expect(screen.getByLabelText("La tarea tiene entregable")).toBeChecked();
    expect(screen.getByLabelText(/^Comentarios/)).toHaveValue("Ask for the logo");
    expect(screen.getByText("Web")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Horas registradas/)).not.toBeInTheDocument();
  });

  it("saves the changes, including the stage, and goes back to the detail", async () => {
    mockApi(PROJECT, () => Promise.resolve({ ...TASK, name: "Landing", stageId: "s2" }));

    render(<EditTaskPage />);
    const name = await screen.findByLabelText("Nombre");
    await userEvent.clear(name);
    await userEvent.type(name, "Landing");
    await userEvent.selectOptions(screen.getByLabelText("Etapa"), "Desarrollo");
    expect(screen.getByRole("radio", { name: "Media" })).toBeChecked();
    await userEvent.click(screen.getByRole("radio", { name: "Baja" }));
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(push).toHaveBeenCalledWith("/projects/p1/tasks/t1");
    expect(putBody()).toEqual({
      name: "Landing",
      stageId: "s2",
      description: "Home and contact",
      status: "InProgress",
      priority: "Low",
      estimatedHours: 4,
      dueDate: "2027-03-01",
      hasDeliverable: true,
      tags: ["Web"],
      comments: "Ask for the logo",
    });
    expect(putBody()).not.toHaveProperty("loggedHours");
    expect(takeNotice()).toBe('Guardamos los cambios de la tarea "Landing".');
  });

  it("does not save without a name", async () => {
    mockApi(PROJECT, () => Promise.resolve(TASK));

    render(<EditTaskPage />);
    await userEvent.clear(await screen.findByLabelText("Nombre"));
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("El nombre es obligatorio.")).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalledWith("/api/projects/p1/tasks/t1", expect.objectContaining({ method: "PUT" }));
  });

  it("keeps the typed data and shows the error when saving fails", async () => {
    mockApi(PROJECT, () =>
      Promise.reject(new ApiError(400, { status: 400, errorCode: "invalid_stage" })),
    );

    render(<EditTaskPage />);
    const name = await screen.findByLabelText("Nombre");
    await userEvent.clear(name);
    await userEvent.type(name, "Landing");
    await userEvent.click(screen.getByRole("radio", { name: "Alta" }));
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Elegí una etapa del proyecto.");
    expect(name).toHaveValue("Landing");
    expect(screen.getByRole("radio", { name: "Alta" })).toBeChecked();
    expect(push).not.toHaveBeenCalled();
  });

  it("lets the user cancel and go back to the detail", async () => {
    mockApi(PROJECT, () => Promise.resolve(TASK));

    render(<EditTaskPage />);

    expect(await screen.findByRole("link", { name: "Cancelar" })).toHaveAttribute("href", "/projects/p1/tasks/t1");
  });

  it("shows an error when the task does not exist or is not the user's", async () => {
    apiFetch.mockImplementation((path: string) =>
      path === "/api/projects/p1/tasks/t1"
        ? Promise.reject(new ApiError(404, null))
        : Promise.resolve(path === "/api/tags" ? [] : PROJECT),
    );

    render(<EditTaskPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("La tarea no existe.");
  });
});
