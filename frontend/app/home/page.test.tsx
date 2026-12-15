import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import HomePage from "./page";

const PROFILE = {
  id: "1",
  email: "ana@example.com",
  name: "Ana",
  industry: null,
  hourlyRate: null,
  createdAt: "2026-01-01T00:00:00Z",
};
const replace = vi.fn();
const push = vi.fn();
const router = { replace, push };
const apiFetch = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("../../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const project = (overrides: Record<string, unknown>) => ({
  id: "p1",
  clientId: "c1",
  clientName: "Luna Café",
  name: "Identidad visual",
  status: "InProgress",
  createdAt: "2026-11-01T10:00:00Z",
  dueDate: "2026-12-22",
  tags: [],
  ...overrides,
});

const task = (overrides: Record<string, unknown>) => ({
  id: "t1",
  stageId: null,
  name: "Bocetar logotipo",
  status: "Planning",
  estimatedHours: null,
  loggedHours: 0,
  priority: "Medium",
  createdAt: "2026-11-21T18:00:00Z",
  dueDate: null,
  hasDeliverable: false,
  tags: [],
  ...overrides,
});

/** Answers by URL: the profile, the projects, the tasks of each project and the clients. */
function mockApi(
  projects: unknown[],
  tasksByProject: Record<string, unknown[]>,
  clients: unknown[] = [{ id: "c1", name: "Luna Café" }],
  events: unknown[] = [],
) {
  apiFetch.mockImplementation((url: string) => {
    if (url === "/api/users/me") return Promise.resolve(PROFILE);
    if (url === "/api/projects") return Promise.resolve(projects);
    if (url === "/api/clients") return Promise.resolve(clients);
    if (url.startsWith("/api/events")) return Promise.resolve(events);
    const match = url.match(/^\/api\/projects\/(\w+)\/tasks$/);
    if (match) return Promise.resolve(tasksByProject[match[1]] ?? []);
    if (url.match(/^\/api\/projects\/\w+\/tasks\/\w+$/)) {
      return Promise.resolve({ ...task({}), description: null, comments: null });
    }
    if (url.match(/^\/api\/projects\/\w+$/)) return Promise.resolve({ ...project({}), hasStages: false, stages: [] });
    return Promise.reject(new Error(`Unexpected ${url}`));
  });
}

describe("HomePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 3, 10));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("goes to login when there is no token", () => {
    render(<HomePage />);

    expect(replace).toHaveBeenCalledWith("/login");
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("clears the token and goes to login when the profile request fails", async () => {
    localStorage.setItem("kioskitos_token", "expired");
    apiFetch.mockRejectedValueOnce(new Error("401"));
    render(<HomePage />);

    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
    expect(localStorage.getItem("kioskitos_token")).toBeNull();
  });

  it("shows today's pending tasks of every active project, overdue first", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi(
      [project({}), project({ id: "p2", name: "Web", clientName: "Sur" }), project({ id: "p3", status: "Finished" })],
      {
        p1: [
          task({ id: "t1", name: "Bocetar logotipo", dueDate: "2026-12-08" }),
          task({ id: "t2", name: "Ya hecha", status: "Finished" }),
        ],
        p2: [task({ id: "t3", name: "Enviar propuesta", dueDate: "2026-12-01" })],
        p3: [task({ id: "t4", name: "De un proyecto finalizado" })],
      },
    );
    render(<HomePage />);

    expect(await screen.findByRole("heading", { level: 1, name: "Hoy" })).toBeInTheDocument();
    expect(screen.getByText("Jueves 3 de diciembre")).toBeInTheDocument();
    const pending = within(await screen.findByRole("region", { name: "Tareas sin finalizar" }));
    const names = (await pending.findAllByRole("button", { pressed: false })).map((b) => b.textContent);
    expect(names).toEqual(["Enviar propuesta", "Bocetar logotipo"]);
    expect(pending.getByText("Venció el 1 dic")).toBeInTheDocument();
    expect(pending.getByText("Sur · Web")).toBeInTheDocument();
    expect(pending.getByText("8 dic")).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalledWith("/api/projects/p3/tasks", expect.anything());
  });

  it("shows today's events, including the ones that started before today", async () => {
    const event = (id: string, title: string, startsAt: string, endsAt: string) => ({
      id,
      title,
      description: null,
      startsAt,
      endsAt,
      isAllDay: false,
      isDone: false,
      link: null,
      syncStatus: "Synced",
      syncError: null,
      googleEventId: id,
      createdAt: "2026-12-01T12:00:00Z",
      updatedAt: "2026-12-01T12:00:00Z",
    });
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi([], {}, [], [
      event("e1", "Workshop", "2026-12-02T12:00:00Z", "2026-12-04T12:00:00Z"),
      event("e2", "Reunión con Luna Café", "2026-12-03T16:00:00Z", "2026-12-03T17:00:00Z"),
    ]);

    render(<HomePage />);

    const section = within(await screen.findByRole("region", { name: "Eventos de hoy" }));
    expect(await section.findAllByRole("article")).toHaveLength(2);
    expect(section.getByRole("link", { name: "Reunión con Luna Café" })).toHaveAttribute("href", "/events/e2");
    const from = new Date(2026, 11, 3).toISOString();
    const to = new Date(2026, 11, 4).toISOString();
    expect(apiFetch).toHaveBeenCalledWith(
      `/api/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      expect.anything(),
    );
  });

  it("hides the events section when nothing is scheduled for today", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi([], {}, []);

    render(<HomePage />);

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(expect.stringMatching(/^\/api\/events\?/), expect.anything()),
    );
    expect(screen.queryByRole("heading", { name: "Eventos de hoy" })).not.toBeInTheDocument();
  });

  it("shows the projects in progress with a link to all of them", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi([project({}), project({ id: "p2", name: "Web", status: "Planning" })], {});
    render(<HomePage />);

    const section = within(await screen.findByRole("region", { name: "Proyectos en curso" }));
    expect(section.getByRole("link", { name: /Identidad visual/ })).toHaveAttribute(
      "href",
      "/projects/p1?from=projects",
    );
    expect(section.queryByRole("link", { name: /Web/ })).not.toBeInTheDocument();
    expect(section.getByRole("link", { name: "Ver todos" })).toHaveAttribute("href", "/projects");
  });

  it("invites to create a task when there are none pending", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi([project({})], { p1: [task({ status: "Finished" })] });
    render(<HomePage />);

    expect(await screen.findByText("No tenés tareas pendientes")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Primeros pasos" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Crear tarea" }));
    expect(screen.getByRole("dialog", { name: "Nueva tarea" })).toBeInTheDocument();
  });

  it("keeps the first steps until the first task, with the task step current", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi([project({})], {});
    render(<HomePage />);

    expect(await screen.findByRole("heading", { name: "Primeros pasos" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Listo:\s*Crear proyecto$/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Tareas sin finalizar" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Proyectos en curso" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Crear tarea" }));
    expect(screen.getByRole("dialog", { name: "Nueva tarea" })).toBeInTheDocument();
  });

  it("invites to create a project when there are no active ones", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi([project({ status: "Finished" })], {});
    render(<HomePage />);

    expect(await screen.findByText("No tenés proyectos activos")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Crear proyecto" }));
    expect(push).toHaveBeenCalledWith("/projects/new");
  });

  it("guides a new account through the first steps, starting at registering a client", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi([], {}, []);
    render(<HomePage />);

    expect(await screen.findByRole("heading", { name: "Primeros pasos" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Registrar cliente" })).toHaveAttribute("href", "/clients/new");
    expect(screen.getByRole("button", { name: "Crear proyecto" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Crear tarea" })).toBeDisabled();
    expect(screen.queryByRole("heading", { name: "Tareas sin finalizar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Proyectos en curso" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nueva tarea" })).not.toBeInTheDocument();
  });

  it("marks the client step as done when there are clients but no projects", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi([], {});
    render(<HomePage />);

    expect(await screen.findByRole("heading", { name: "Primeros pasos" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Listo:\s*Registrar cliente$/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Registrar cliente" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Crear proyecto" })).toHaveAttribute("href", "/projects/new");
  });

  it("changes a task status from its post-it", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi([project({})], { p1: [task({})] });
    render(<HomePage />);

    const select = await screen.findByLabelText("Estado de Bocetar logotipo");
    apiFetch.mockResolvedValueOnce(task({ status: "InProgress" }));
    await userEvent.selectOptions(select, "InProgress");

    expect(apiFetch).toHaveBeenLastCalledWith(
      "/api/projects/p1/tasks/t1/status",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "InProgress" }) }),
    );
    await vi.waitFor(() => expect(select).toHaveValue("InProgress"));
  });

  it("opens a task in the side panel", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi([project({})], { p1: [task({})] });
    render(<HomePage />);

    await userEvent.click(await screen.findByRole("button", { name: "Bocetar logotipo" }));

    expect(screen.getByRole("button", { name: "Bocetar logotipo" })).toHaveAttribute("aria-pressed", "true");
    const panel = within(screen.getByRole("complementary", { name: "Detalle de la tarea" }));
    expect(await panel.findByText("Luna Café · Identidad visual")).toBeInTheDocument();
  });
});
