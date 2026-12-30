import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../services/apiError";
import { TASK_DRAG_TYPE } from "../../services/calendar";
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
  planningId: "b1",
  isAllDay: false,
  estimatedHours: null,
};

const UNPLANNED: UserTask = {
  ...TASK,
  id: "t2",
  name: "Banner para redes",
  plannedStart: null,
  plannedEnd: null,
  planningId: null,
  estimatedHours: 1.5,
};

const EVENT: CalendarEvent = {
  id: "e1",
  title: "Reunión con Luna Café",
  description: null,
  startsAt: local(11, 15).toISOString(),
  endsAt: local(11, 16).toISOString(),
  isAllDay: false,
  link: null,
  syncStatus: "Synced",
  syncError: null,
  googleEventId: "g1",
  createdAt: "2026-12-07T12:00:00Z",
  updatedAt: "2026-12-07T12:00:00Z",
};

type Responses = { planned?: unknown; unplanned?: unknown; events?: unknown; pending?: unknown };

/** Answers each endpoint; an Error value makes that request fail. */
function serve({ planned = [TASK], unplanned = [UNPLANNED], events = [EVENT], pending = [TASK, UNPLANNED] }: Responses = {}) {
  const answer = (value: unknown) => (value instanceof Error ? Promise.reject(value) : Promise.resolve(value));
  apiFetch.mockImplementation((url: string, init?: RequestInit) => {
    if (url.startsWith("/api/tasks?unplanned=true")) return answer(unplanned);
    if (url === "/api/tasks?pending=true") return answer(pending);
    if (url.includes("/plannings")) {
      return answer(init?.method === "DELETE" ? undefined : { id: "b9", ...JSON.parse(String(init?.body)) });
    }
    if (url.startsWith("/api/tasks?")) return answer(planned);
    if (url.startsWith("/api/events")) return answer(events);
    return new Promise(() => {}); // e.g. the task detail of the panel: stays loading
  });
}

/** Calls that asked for "Tareas por planificar". */
const unplannedCalls = () =>
  apiFetch.mock.calls.map(([url]) => url as string).filter((url) => url.startsWith("/api/tasks?unplanned=true"));

/** The writes made to the plannings endpoints: [url, method, body]. */
const planningWrites = () =>
  apiFetch.mock.calls
    .filter(([url]) => (url as string).includes("/plannings"))
    .map(([url, init]) => [url, (init as RequestInit).method, init.body ? JSON.parse(String(init.body)) : undefined]);

// jsdom has no DragEvent: without it the drop would carry no pointer position.
class TestDragEvent extends MouseEvent {}
Object.defineProperty(window, "DragEvent", { value: TestDragEvent, configurable: true });

/** Drops the task "projectId:taskId" on an element, `y` pixels below its top. */
function dropTask(target: Element, taskKey: string, y = 0) {
  const dataTransfer = {
    types: [TASK_DRAG_TYPE],
    getData: (type: string) => (type === TASK_DRAG_TYPE ? taskKey : ""),
    dropEffect: "none",
  };
  fireEvent.dragOver(target, { dataTransfer, clientY: y });
  fireEvent.drop(target, { dataTransfer, clientY: y });
}

/** The query parameters of the calls made to an endpoint. */
const callsTo = (path: string) =>
  apiFetch.mock.calls
    .map(([url]) => url as string)
    .filter((url) => url.startsWith(`${path}?`) && !url.includes("unplanned") && !url.includes("pending"))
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
    expect(screen.getByRole("button", { name: /^Reunión con Luna Café, evento de Google Calendar/ })).toBeInTheDocument();

    const upcoming = within(screen.getByRole("region", { name: "Tareas por planificar" }));
    expect(await upcoming.findByRole("article", { name: "Banner para redes" })).toBeInTheDocument();
    // From the start of the local day, so tasks planned only on past days show up again.
    expect(new URLSearchParams(unplannedCalls()[0].split("?")[1]).get("since")).toBe(local(10, 0).toISOString());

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

    const message = await screen.findByText("No tenés tareas ni eventos esta semana");
    expect(message).toBeInTheDocument();
    // The message must not catch the pointer: tasks are dropped on the grid below it.
    expect(message.closest(".pointer-events-auto")).toBeNull();
    expect(await screen.findByText("No tenés tareas por planificar")).toBeInTheDocument();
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

    expect(await screen.findByText(/No pudimos cargar tus tareas por planificar/)).toBeInTheDocument();

    serve();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("article", { name: "Banner para redes" })).toBeInTheDocument();
  });

  it("opens a block's summary first, and the full task from its title", async () => {
    serve();
    render(<PlanningPage />);

    await userEvent.click(await screen.findByRole("button", { name: /^Diseñar logo, En curso/ }));

    const summary = screen.getByRole("dialog", { name: "Diseñar logo" });
    expect(within(summary).getByText(/Luna Café · Identidad visual/)).toBeInTheDocument();
    expect(within(summary).getByText(/10:00 – 12:00/)).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "Detalle de la tarea" })).not.toBeInTheDocument();

    await userEvent.click(within(summary).getByRole("button", { name: "Diseñar logo" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Detalle de la tarea" })).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/tasks/t1", expect.anything());
  });

  it("moves a block from its summary and reloads the calendar and the list", async () => {
    serve();
    render(<PlanningPage />);
    await userEvent.click(await screen.findByRole("button", { name: /^Diseñar logo, En curso/ }));

    await userEvent.click(screen.getByRole("button", { name: "Mover" }));
    const dialog = screen.getByRole("dialog", { name: "Mover bloque" });
    expect(within(dialog).getByLabelText("Fecha")).toHaveValue("2026-12-09");
    expect(within(dialog).getByLabelText("Hora de inicio (opcional)")).toHaveValue("10:00");
    const end = within(dialog).getByLabelText("Hora de fin (opcional)");
    expect(end).toHaveValue("12:00");

    await userEvent.clear(end);
    await userEvent.type(end, "13:00");
    const before = unplannedCalls().length;
    await userEvent.click(within(dialog).getByRole("button", { name: "Guardar cambios" }));

    expect(planningWrites()).toEqual([
      [
        "/api/projects/p1/tasks/t1/plannings/b1",
        "PUT",
        { isAllDay: false, startsAt: local(9, 10).toISOString(), endsAt: local(9, 13).toISOString() },
      ],
    ]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(unplannedCalls().length).toBeGreaterThan(before);
  });

  it("removes a block from its summary after confirming", async () => {
    serve();
    render(<PlanningPage />);
    await userEvent.click(await screen.findByRole("button", { name: /^Diseñar logo, En curso/ }));

    await userEvent.click(screen.getByRole("button", { name: "Quitar" }));
    await userEvent.click(screen.getByRole("button", { name: "Sí, quitar" }));

    expect(planningWrites()).toEqual([["/api/projects/p1/tasks/t1/plannings/b1", "DELETE", undefined]]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says a block was already gone before closing its summary and reloading", async () => {
    serve();
    const answer = apiFetch.getMockImplementation()!;
    apiFetch.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === "DELETE"
        ? Promise.reject(new ApiError(404, { errorCode: "planning_not_found" } as never))
        : answer(url, init),
    );
    render(<PlanningPage />);
    await userEvent.click(await screen.findByRole("button", { name: /^Diseñar logo, En curso/ }));
    await userEvent.click(screen.getByRole("button", { name: "Quitar" }));
    const before = unplannedCalls().length;
    await userEvent.click(screen.getByRole("button", { name: "Sí, quitar" }));

    expect(await screen.findByText(/Ese bloque ya no existe/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(unplannedCalls().length).toBeGreaterThan(before);
  });

  it("reloads the open task panel when a block is removed from the calendar", async () => {
    serve();
    render(<PlanningPage />);
    const block = await screen.findByRole("button", { name: /^Diseñar logo, En curso/ });
    await userEvent.click(block);
    await userEvent.click(screen.getByRole("button", { name: "Ver tarea" }));
    const panelLoads = () => apiFetch.mock.calls.filter(([url]) => url === "/api/projects/p1/tasks/t1").length;
    const before = panelLoads();

    await userEvent.click(screen.getByRole("button", { name: /^Diseñar logo, En curso/ }));
    await userEvent.click(screen.getByRole("button", { name: "Quitar" }));
    await userEvent.click(screen.getByRole("button", { name: "Sí, quitar" }));

    expect(panelLoads()).toBe(before + 1);
  });

  it("closes only the confirmation on Escape, keeping the summary open", async () => {
    serve();
    render(<PlanningPage />);
    await userEvent.click(await screen.findByRole("button", { name: /^Diseñar logo, En curso/ }));
    await userEvent.click(screen.getByRole("button", { name: "Quitar" }));
    expect(screen.getByRole("dialog", { name: "¿Quitar este bloque?" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog", { name: "¿Quitar este bloque?" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Diseñar logo" })).toBeInTheDocument();
    expect(planningWrites()).toEqual([]);
  });

  it("opens an event's summary, whose title links to the event", async () => {
    serve();
    render(<PlanningPage />);

    await userEvent.click(await screen.findByRole("button", { name: /^Reunión con Luna Café, evento de Google Calendar/ }));

    const summary = screen.getByRole("dialog", { name: "Reunión con Luna Café" });
    expect(within(summary).getByRole("link", { name: "Reunión con Luna Café" })).toHaveAttribute("href", "/events/e1");
    expect(within(summary).getByRole("button", { name: "Editar" })).toBeInTheDocument();
  });

  it("opens the task panel from the tasks to plan", async () => {
    serve();
    render(<PlanningPage />);

    const item = await screen.findByRole("article", { name: "Banner para redes" });
    await userEvent.click(within(item).getByRole("button", { name: "Banner para redes" }));
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/tasks/t2", expect.anything());
  });

  it("adds an event or a task planning from the same dialog", async () => {
    serve();
    render(<PlanningPage />);

    await userEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect(screen.getByRole("dialog", { name: "Nuevo evento" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Evento" })).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(screen.getByRole("button", { name: "Tarea" }));

    const dialog = screen.getByRole("dialog", { name: "Planificar tarea" });
    // Every pending task, also the ones already planned: a task can be planned several times.
    const select = await within(dialog).findByLabelText("Tarea");
    expect(within(select).getByRole("option", { name: /^Diseñar logo/ })).toBeInTheDocument();
    expect(within(select).getByRole("option", { name: /^Banner para redes/ })).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: "Planificar" }));
    expect(within(dialog).getByText("Elegí una tarea.")).toBeInTheDocument();
    expect(planningWrites()).toEqual([]);
  });

  it("opens the dialog at the time clicked on the calendar", async () => {
    serve();
    const { container } = render(<PlanningPage />);
    await screen.findByRole("button", { name: /^Diseñar logo/ });

    // jsdom puts the column at the top and the click at y = 0: the first hour of the grid.
    await userEvent.click(container.querySelector('[data-day="2026-12-10"]')!);

    const dialog = screen.getByRole("dialog", { name: "Nuevo evento" });
    expect(within(dialog).getByLabelText("Fecha de inicio")).toHaveValue("2026-12-10");
    expect(within(dialog).getByLabelText("Hora de inicio")).toHaveValue("08:00");
    expect(within(dialog).getByLabelText("Hora de fin")).toHaveValue("09:00");
  });

  it("plans a task dragged onto the calendar, for its estimated hours", async () => {
    serve();
    const { container } = render(<PlanningPage />);
    await screen.findByRole("article", { name: "Banner para redes" });

    // Two hours below the first hour (08:00): 10:00. The task is estimated at 1.5 h.
    dropTask(container.querySelector('[data-day="2026-12-10"]')!, "p1:t2", 96);

    const dialog = screen.getByRole("dialog", { name: "Planificar tarea" });
    expect(await within(dialog).findByLabelText("Tarea")).toHaveValue("p1:t2");
    expect(within(dialog).getByLabelText("Fecha")).toHaveValue("2026-12-10");
    expect(within(dialog).getByLabelText("Hora de inicio (opcional)")).toHaveValue("10:00");
    expect(within(dialog).getByLabelText("Hora de fin (opcional)")).toHaveValue("11:30");

    await userEvent.click(within(dialog).getByRole("button", { name: "Planificar" }));

    expect(planningWrites()).toEqual([
      [
        "/api/projects/p1/tasks/t2/plannings",
        "POST",
        {
          isAllDay: false,
          startsAt: local(10, 10).toISOString(),
          endsAt: new Date(2026, 11, 10, 11, 30).toISOString(),
        },
      ],
    ]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("plans a task dropped on a day of the month for the whole day", async () => {
    serve();
    const { container } = render(<PlanningPage />);
    await screen.findByRole("article", { name: "Banner para redes" });
    await userEvent.click(screen.getByRole("button", { name: "Mes" }));
    await screen.findByRole("region", { name: "Martes 15 de diciembre" });

    dropTask(container.querySelector('[data-day="2026-12-15"]')!, "p1:t2");

    const dialog = screen.getByRole("dialog", { name: "Planificar tarea" });
    expect(await within(dialog).findByLabelText("Tarea")).toHaveValue("p1:t2");
    expect(within(dialog).getByLabelText("Hora de inicio (opcional)")).toHaveValue("");

    await userEvent.click(within(dialog).getByRole("button", { name: "Planificar" }));

    expect(planningWrites()).toEqual([
      [
        "/api/projects/p1/tasks/t2/plannings",
        "POST",
        { isAllDay: true, startsAt: "2026-12-15T00:00:00Z", endsAt: "2026-12-16T00:00:00Z" },
      ],
    ]);
  });

  it("plans a task from its Planificar button in the list", async () => {
    serve();
    render(<PlanningPage />);

    await userEvent.click(await screen.findByRole("button", { name: "Planificar Banner para redes" }));

    const dialog = screen.getByRole("dialog", { name: "Planificar tarea" });
    expect(await within(dialog).findByLabelText("Tarea")).toHaveValue("p1:t2");
  });
});
