import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CalendarEvent } from "../../services/events";
import type { UserTask } from "../../services/tasks";
import PlanningPage from "./page";

const replace = vi.fn();
const router = { replace };
const apiFetch = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));
vi.mock("../../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

// Local times, so the tests hold in any time zone. "Today" is Thursday 10 December 2026.
const local = (day: number, hour: number) => new Date(2026, 11, day, hour);
const NOW = local(10, 12);

const TASK: UserTask = {
  id: "t1",
  name: "Diseñar logo",
  projectId: "p1",
  projectName: "Identidad visual",
  clientName: "Luna Café",
  stageId: null,
  stageName: null,
  status: "InProgress",
  priority: "High",
  dueDate: "2026-12-18",
  plannedStart: local(9, 10).toISOString(),
  plannedEnd: local(9, 12).toISOString(),
};

const UNPLANNED: UserTask = {
  ...TASK,
  id: "t2",
  name: "Banner para redes",
  plannedStart: null,
  plannedEnd: null,
};

const EVENT: CalendarEvent = {
  id: "e1",
  title: "Reunión con Luna Café",
  description: null,
  startsAt: local(11, 15).toISOString(),
  endsAt: local(11, 16).toISOString(),
  isAllDay: false,
  isDone: false,
  link: null,
  syncStatus: "Synced",
  syncError: null,
  googleEventId: "g1",
  createdAt: "2026-12-07T12:00:00Z",
  updatedAt: "2026-12-07T12:00:00Z",
};

type Responses = { planned?: unknown; unplanned?: unknown; events?: unknown };

/** Answers each endpoint; an Error value makes that request fail. */
function serve({ planned = [TASK], unplanned = [UNPLANNED], events = [EVENT] }: Responses = {}) {
  const answer = (value: unknown) => (value instanceof Error ? Promise.reject(value) : Promise.resolve(value));
  apiFetch.mockImplementation((url: string) => {
    if (url === "/api/tasks?unplanned=true") return answer(unplanned);
    if (url.startsWith("/api/tasks?")) return answer(planned);
    if (url.startsWith("/api/events")) return answer(events);
    return new Promise(() => {}); // e.g. the task detail of the panel: stays loading
  });
}

/** The query parameters of the calls made to an endpoint. */
const callsTo = (path: string) =>
  apiFetch.mock.calls
    .map(([url]) => url as string)
    .filter((url) => url.startsWith(`${path}?`) && !url.includes("unplanned"))
    .map((url) => new URLSearchParams(url.split("?")[1]));

describe("PlanningPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    localStorage.setItem("kioskitos_token", "jwt");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("redirects to login when there is no session", () => {
    localStorage.clear();
    render(<PlanningPage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("shows the current week with its tasks and events, and the tasks to plan", async () => {
    serve();
    render(<PlanningPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Planificación" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Planificación" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "7 – 13 de diciembre de 2026" })).toBeInTheDocument();

    expect(await screen.findByRole("button", { name: /^Diseñar logo, En curso/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Reunión con Luna Café, evento de Google Calendar/ })).toBeInTheDocument();

    const upcoming = within(screen.getByRole("region", { name: "Próximas tareas" }));
    expect(await upcoming.findByRole("article", { name: "Banner para redes" })).toBeInTheDocument();

    // Both requests ask for the whole visible week, Monday 7 to Monday 14 at local midnight.
    for (const params of [...callsTo("/api/tasks"), ...callsTo("/api/events")]) {
      expect(params.get("from")).toBe(local(7, 0).toISOString());
      expect(params.get("to")).toBe(local(14, 0).toISOString());
    }
    expect(callsTo("/api/events")[0].get("limit")).toBe("500");
  });

  it("moves between weeks and back to today", async () => {
    serve();
    render(<PlanningPage />);
    await screen.findByRole("button", { name: /^Diseñar logo/ });

    await userEvent.click(screen.getByRole("button", { name: "Semana siguiente" }));

    expect(screen.getByRole("heading", { name: "14 – 20 de diciembre de 2026" })).toBeInTheDocument();
    expect(callsTo("/api/tasks").at(-1)?.get("from")).toBe(local(14, 0).toISOString());

    await userEvent.click(screen.getByRole("button", { name: "Semana anterior" }));
    await userEvent.click(screen.getByRole("button", { name: "Semana anterior" }));
    expect(screen.getByRole("heading", { name: "30 de noviembre – 6 de diciembre de 2026" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Hoy" }));
    expect(screen.getByRole("heading", { name: "7 – 13 de diciembre de 2026" })).toBeInTheDocument();
  });

  it("switches to the month and opens a day of it in the week view", async () => {
    serve();
    render(<PlanningPage />);
    await screen.findByRole("button", { name: /^Diseñar logo/ });

    await userEvent.click(screen.getByRole("button", { name: "Mes" }));

    expect(screen.getByRole("heading", { name: "Diciembre de 2026" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mes" })).toHaveAttribute("aria-pressed", "true");
    // Whole weeks: from Monday 30 November to Monday 4 January.
    expect(callsTo("/api/tasks").at(-1)?.get("from")).toBe(new Date(2026, 10, 30).toISOString());
    expect(callsTo("/api/tasks").at(-1)?.get("to")).toBe(new Date(2027, 0, 4).toISOString());
    expect(await screen.findByRole("region", { name: "Miércoles 9 de diciembre" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Semana" }));
    expect(screen.getByRole("heading", { name: "7 – 13 de diciembre de 2026" })).toBeInTheDocument();
  });

  it("keeps Tablero visible but disabled until the board exists", () => {
    serve();
    render(<PlanningPage />);

    expect(screen.getByRole("button", { name: "Calendario" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Tablero" })).toBeDisabled();
  });

  it("shows the empty states of the calendar and of the tasks to plan", async () => {
    serve({ planned: [], unplanned: [], events: [] });
    render(<PlanningPage />);

    expect(await screen.findByText("No tenés tareas ni eventos esta semana")).toBeInTheDocument();
    expect(await screen.findByText("No tenés tareas sin planificar")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver proyectos" })).toHaveAttribute("href", "/projects");
  });

  it("shows a calendar error with retry while the tasks to plan still load", async () => {
    serve({ events: new Error("down") });
    render(<PlanningPage />);

    expect(await screen.findByText(/No pudimos cargar tu planificación/)).toBeInTheDocument();
    expect(await screen.findByRole("article", { name: "Banner para redes" })).toBeInTheDocument();

    serve();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("button", { name: /^Diseñar logo/ })).toBeInTheDocument();
    expect(screen.queryByText(/No pudimos cargar tu planificación/)).not.toBeInTheDocument();
  });

  it("shows an error in the tasks to plan with retry", async () => {
    serve({ unplanned: new Error("down") });
    render(<PlanningPage />);

    expect(await screen.findByText(/No pudimos cargar tus próximas tareas/)).toBeInTheDocument();

    serve();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("article", { name: "Banner para redes" })).toBeInTheDocument();
  });

  it("opens the task panel from the calendar and from the tasks to plan", async () => {
    serve();
    render(<PlanningPage />);

    await userEvent.click(await screen.findByRole("button", { name: /^Diseñar logo/ }));
    expect(screen.getByRole("complementary", { name: "Detalle de la tarea" })).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/tasks/t1", expect.anything());

    const item = await screen.findByRole("article", { name: "Banner para redes" });
    await userEvent.click(within(item).getByRole("button"));
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/tasks/t2", expect.anything());
  });

  it("opens the new event dialog", async () => {
    serve();
    render(<PlanningPage />);

    await userEvent.click(screen.getByRole("button", { name: "Nuevo evento" }));

    expect(screen.getByRole("dialog", { name: "Nuevo evento" })).toBeInTheDocument();
  });
});
