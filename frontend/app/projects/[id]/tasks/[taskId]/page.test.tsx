import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../../../services/apiError";
import { setNotice, takeNotice } from "../../../../../services/notice";
import TaskPage from "./page";

const replace = vi.fn();
const router = { replace };
const apiFetch = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ id: "p1", taskId: "t1" }),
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
  stages: [{ id: "s1", name: "Diseño", status: "Planning" }],
};

const TASK = {
  id: "t1",
  projectId: "p1",
  stageId: "s1",
  name: "Wireframes",
  description: "Home and contact",
  status: "InReview",
  estimatedHours: 4,
  loggedHours: 0,
  priority: "High",
  createdAt: "2026-11-21T18:00:00Z",
  updatedAt: "2026-11-21T18:00:00Z",
  dueDate: "2027-03-01",
  hasDeliverable: true,
  comments: "Ask for the logo",
  tags: [{ id: "g1", name: "Web" }],
};

const EVENT = {
  id: "e1",
  title: "Revisión con el cliente",
  description: null,
  startsAt: "2027-02-25T00:00:00Z",
  endsAt: "2027-02-26T00:00:00Z",
  isAllDay: true,
  isDone: false,
  link: { type: "Task", id: "t1", name: "Wireframes", projectId: "p1" },
  syncStatus: "Pending",
  syncError: "NotConnected",
  googleEventId: null,
  createdAt: "2026-12-07T12:00:00Z",
  updatedAt: "2026-12-07T12:00:00Z",
};

// The page loads the project, the task and its events in parallel, so answer by path.
const answer = (task: () => Promise<unknown>) =>
  apiFetch.mockImplementation((path: string) =>
    path.startsWith("/api/events")
      ? Promise.resolve([EVENT])
      : path.includes("/tasks/")
        ? task()
        : Promise.resolve(PROJECT),
  );

describe("TaskPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("redirects to login when there is no session", () => {
    localStorage.clear();
    render(<TaskPage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("shows the full task detail", async () => {
    answer(() => Promise.resolve(TASK));

    render(<TaskPage />);

    expect(await screen.findByRole("heading", { level: 1, name: "Wireframes" })).toBeInTheDocument();
    expect(screen.getByLabelText("Estado de Wireframes")).toHaveValue("InReview");
    expect(screen.getByText("Prioridad alta")).toBeInTheDocument();
    expect(screen.getByText("1 mar 2027")).toBeInTheDocument();
    expect(screen.getByText("4 h estimadas · 0 h registradas")).toBeInTheDocument();
    expect(screen.getByText("Sí")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Etiquetas" })).getByText("Web")).toBeInTheDocument();
    expect(screen.getByText("Home and contact")).toBeInTheDocument();
    expect(screen.getByText("Ask for the logo")).toBeInTheDocument();
    const breadcrumb = within(screen.getByRole("navigation", { name: "Ruta" }));
    expect(breadcrumb.getByRole("link", { name: "Diseño" })).toHaveAttribute("href", "/projects/p1/stages/s1");
    expect(breadcrumb.getByRole("link", { name: "Website" })).toHaveAttribute("href", "/projects/p1");
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/tasks/t1", expect.anything());
  });

  it("shows the events of the task", async () => {
    answer(() => Promise.resolve(TASK));

    render(<TaskPage />);

    const card = await screen.findByRole("article", { name: "Revisión con el cliente" });
    expect(within(card).getByRole("link", { name: "Revisión con el cliente" })).toHaveAttribute("href", "/events/e1");
    expect(within(card).getByText("Pendiente de sincronizar")).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/events?linkType=Task&linkId=t1", expect.anything());
  });

  it("offers to edit the task and shows the notice left by the edit page", async () => {
    answer(() => Promise.resolve(TASK));
    setNotice('Guardamos los cambios de la tarea "Wireframes".');

    render(<TaskPage />);

    expect(await screen.findByRole("link", { name: "Editar tarea" })).toHaveAttribute(
      "href",
      "/projects/p1/tasks/t1/edit",
    );
    expect(screen.getByText('Guardamos los cambios de la tarea "Wireframes".')).toHaveRole("status");
  });

  it("deletes the task and goes back to its stage with a notice", async () => {
    answer(() => Promise.resolve(TASK));
    render(<TaskPage />);

    await userEvent.click(await screen.findByRole("button", { name: "Eliminar tarea" }));
    apiFetch.mockResolvedValueOnce(undefined);
    await userEvent.click(screen.getByRole("button", { name: "Sí, eliminar" }));

    expect(apiFetch).toHaveBeenLastCalledWith(
      "/api/projects/p1/tasks/t1",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(replace).toHaveBeenCalledWith("/projects/p1/stages/s1");
    expect(takeNotice()).toBe("Eliminamos la tarea «Wireframes».");
  });

  it("goes back to the project after deleting a task without stage", async () => {
    answer(() => Promise.resolve({ ...TASK, stageId: null }));
    render(<TaskPage />);

    await userEvent.click(await screen.findByRole("button", { name: "Eliminar tarea" }));
    apiFetch.mockResolvedValueOnce(undefined);
    await userEvent.click(screen.getByRole("button", { name: "Sí, eliminar" }));

    expect(replace).toHaveBeenCalledWith("/projects/p1");
    takeNotice();
  });

  it("links back to the project when the task has no stage", async () => {
    answer(() => Promise.resolve({ ...TASK, stageId: null }));

    render(<TaskPage />);

    await screen.findByRole("heading", { level: 1, name: "Wireframes" });
    const breadcrumb = within(screen.getByRole("navigation", { name: "Ruta" }));
    expect(breadcrumb.getByRole("link", { name: "Website" })).toHaveAttribute("href", "/projects/p1");
    expect(breadcrumb.queryByRole("link", { name: "Diseño" })).not.toBeInTheDocument();
    expect(screen.queryByText("Etapa")).not.toBeInTheDocument();
  });

  it("shows an error when the task does not exist or is not the user's", async () => {
    answer(() => Promise.reject(new ApiError(404, null)));

    render(<TaskPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("La tarea no existe.");
  });
});
