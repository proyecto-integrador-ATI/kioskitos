import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../../../services/apiError";
import { takeNotice } from "../../../../../services/notice";
import NewTaskPage from "./page";

const push = vi.fn();
const replace = vi.fn();
const router = { push, replace }; // stable reference, like Next's real router
const apiFetch = vi.fn();
let searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ id: "p1" }),
  useSearchParams: () => searchParams,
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
  hasStages: false,
  createdAt: "2026-11-21T18:00:00Z",
  dueDate: null,
  tags: [],
  stages: [],
};

const WITH_STAGES = {
  ...PROJECT,
  hasStages: true,
  stages: [
    { id: "s1", name: "Diseño", status: "Planning" },
    { id: "s2", name: "Desarrollo", status: "Planning" },
  ],
};

/** Answers the page's GETs and records the POST body. */
function mockApi(project: object, createTask: () => Promise<unknown>) {
  apiFetch.mockImplementation((path: string, init?: RequestInit) => {
    if (path === "/api/projects/p1") return Promise.resolve(project);
    if (path === "/api/tags") return Promise.resolve([{ id: "t1", name: "Web" }]);
    if (path === "/api/projects/p1/tasks" && init?.method === "POST") return createTask();
    return Promise.reject(new Error(`unexpected ${path}`));
  });
}

const postedBody = () => {
  const call = apiFetch.mock.calls.find(([path]) => path === "/api/projects/p1/tasks");
  return JSON.parse(call![1].body as string);
};

describe("NewTaskPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("kioskitos_token", "jwt");
    searchParams = new URLSearchParams();
    takeNotice();
  });

  it("redirects to login when there is no session", () => {
    localStorage.clear();
    render(<NewTaskPage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("creates a task in a project without stages and goes back with a notice", async () => {
    mockApi(PROJECT, () => Promise.resolve({ id: "k1", name: "Wireframes" }));
    const user = userEvent.setup();
    render(<NewTaskPage />);

    await user.type(await screen.findByLabelText("Nombre"), "  Wireframes ");
    expect(screen.queryByLabelText("Etapa")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Horas estimadas/), "4.5");
    await user.click(screen.getByLabelText("Web"));
    await user.click(screen.getByRole("button", { name: "Crear tarea" }));

    expect(push).toHaveBeenCalledWith("/projects/p1");
    expect(postedBody()).toEqual({
      name: "Wireframes",
      status: "Planning",
      priority: "Medium",
      estimatedHours: 4.5,
      hasDeliverable: false,
      tags: ["Web"],
    });
    expect(takeNotice()).toBe('Creamos la tarea "Wireframes".');
  });

  it("starts at medium priority and sends the chosen one", async () => {
    mockApi(PROJECT, () => Promise.resolve({ id: "k1", name: "Wireframes" }));
    const user = userEvent.setup();
    render(<NewTaskPage />);

    await user.type(await screen.findByLabelText("Nombre"), "Wireframes");
    const priority = within(screen.getByRole("group", { name: "Prioridad" }));
    expect(priority.getByRole("radio", { name: "Media" })).toBeChecked();
    await user.click(priority.getByRole("radio", { name: "Alta" }));
    await user.click(screen.getByRole("button", { name: "Crear tarea" }));

    expect(postedBody()).toMatchObject({ priority: "High" });
  });

  it("requires a stage in a project with stages", async () => {
    mockApi(WITH_STAGES, () => Promise.resolve({ id: "k1", name: "Wireframes" }));
    const user = userEvent.setup();
    render(<NewTaskPage />);

    await user.type(await screen.findByLabelText("Nombre"), "Wireframes");
    await user.click(screen.getByRole("button", { name: "Crear tarea" }));

    expect(await screen.findByText("Elegí una etapa.")).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalledWith("/api/projects/p1/tasks", expect.anything());
  });

  it("preselects the stage it was opened from", async () => {
    searchParams = new URLSearchParams("stageId=s2");
    mockApi(WITH_STAGES, () => Promise.resolve({ id: "k1", name: "Wireframes" }));
    const user = userEvent.setup();
    render(<NewTaskPage />);

    expect(await screen.findByLabelText("Etapa")).toHaveValue("s2");
    await user.type(screen.getByLabelText("Nombre"), "Wireframes");
    await user.click(screen.getByRole("button", { name: "Crear tarea" }));

    expect(postedBody().stageId).toBe("s2");
  });

  it("rejects negative hours", async () => {
    mockApi(PROJECT, () => Promise.resolve({ id: "k1", name: "Wireframes" }));
    const user = userEvent.setup();
    render(<NewTaskPage />);

    await user.type(await screen.findByLabelText("Nombre"), "Wireframes");
    await user.type(screen.getByLabelText(/^Horas estimadas/), "-2");
    await user.click(screen.getByRole("button", { name: "Crear tarea" }));

    expect(await screen.findByText("Ingresá un número de horas entre 0 y 9999,99.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("keeps the data and shows the error when saving fails", async () => {
    mockApi(PROJECT, () =>
      Promise.reject(new ApiError(404, { status: 404, errorCode: "project_not_found" })),
    );
    const user = userEvent.setup();
    render(<NewTaskPage />);

    await user.type(await screen.findByLabelText("Nombre"), "Wireframes");
    await user.click(screen.getByRole("button", { name: "Crear tarea" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("El proyecto no existe.");
    expect(screen.getByLabelText("Nombre")).toHaveValue("Wireframes");
    expect(push).not.toHaveBeenCalled();
  });

  it("links cancel back to the project", async () => {
    mockApi(PROJECT, () => Promise.resolve({}));
    render(<NewTaskPage />);

    expect(await screen.findByRole("link", { name: "Cancelar" })).toHaveAttribute("href", "/projects/p1");
  });
});