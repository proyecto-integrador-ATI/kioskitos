import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { addDays, formatShortDate, todayIso } from "../services/dates";
import type { ProjectProgress } from "../services/projectProgress";
import type { Project } from "../services/projects";
import { ProjectSummary } from "./ProjectSummary";

const apiFetch = vi.fn();
vi.mock("../services/api", () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

const PROJECT: Project = {
  id: "p1",
  clientId: "c1",
  name: "Sitio web",
  description: null,
  objectives: null,
  scope: null,
  status: "InProgress",
  hasStages: true,
  createdAt: "2026-11-17T15:00:00Z",
  updatedAt: null,
  dueDate: "2026-12-22",
  tags: [{ id: "g1", name: "Branding" }],
  stages: [],
  version: 1,
};

const PROGRESS: ProjectProgress = {
  tasks: {
    finished: 3,
    total: 9,
    percentage: 33,
    byStatus: [
      { status: "Planning", count: 6 },
      { status: "Finished", count: 3 },
      { status: "Discarded", count: 1 },
    ],
  },
  stages: [{ id: "s1", name: "Investigación", status: "InReview", finished: 2, total: 3, percentage: 67 }],
  upcomingTasks: [
    { id: "t1", name: "Relevar referencias", stageName: "Investigación", dueDate: addDays(todayIso(), -3) },
    { id: "t2", name: "Definir paleta", stageName: null, dueDate: addDays(todayIso(), 2) },
  ],
};

const NO_TASKS: ProjectProgress = {
  tasks: { finished: 0, total: 0, percentage: 0, byStatus: [{ status: "Discarded", count: 0 }] },
  stages: [],
  upcomingTasks: [],
};

const EVENT = {
  id: "e1",
  title: "Presentación",
  startsAt: "2030-12-11T00:00:00Z",
  endsAt: "2030-12-12T00:00:00Z",
  isAllDay: true,
  syncStatus: "Synced",
};

function mockApi(progress: () => Promise<unknown>, events: () => Promise<unknown> = () => Promise.resolve([])) {
  apiFetch.mockImplementation((url: string) => (url.startsWith("/api/events") ? events() : progress()));
}

function renderSummary() {
  const onOpenTask = vi.fn();
  const onCreateTask = vi.fn();
  render(<ProjectSummary project={PROJECT} clientName="Luna Café" onOpenTask={onOpenTask} onCreateTask={onCreateTask} />);
  return { onOpenTask, onCreateTask };
}

const card = async (name: string) => within(await screen.findByRole("region", { name }));

describe("ProjectSummary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("shows the project data, the task progress and the progress of each stage", async () => {
    mockApi(() => Promise.resolve(PROGRESS));
    renderSummary();

    const tasks = await card("Avance de tareas");
    expect(tasks.getByText("33 %")).toBeInTheDocument();
    expect(tasks.getByText("3 de 9 tareas finalizadas · la descartada no cuenta")).toBeInTheDocument();
    expect(tasks.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "33");

    const data = await card("Datos del proyecto");
    for (const text of ["Luna Café", "En curso", "17 nov 2026", "22 dic 2026", "Branding"]) {
      expect(data.getByText(text)).toBeInTheDocument();
    }

    const stages = await card("Avance por etapa");
    expect(stages.getByRole("link", { name: "Investigación" })).toHaveAttribute("href", "/projects/p1/stages/s1");
    expect(stages.getByText("2 de 3 tareas · 67 %")).toBeInTheDocument();
  });

  it("lists the upcoming due dates, marks the overdue ones and opens a task", async () => {
    mockApi(() => Promise.resolve(PROGRESS));
    const { onOpenTask } = renderSummary();

    const [overdue, next] = (await card("Próximos vencimientos")).getAllByRole("listitem");
    expect(within(overdue).getByText("Vencida")).toBeInTheDocument();
    expect(within(next).getByText(formatShortDate(addDays(todayIso(), 2)))).toBeInTheDocument();
    expect(within(next).getByText("En 2 días")).toBeInTheDocument();
    expect(within(next).getByText("Sitio web")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Relevar referencias" }));
    expect(onOpenTask).toHaveBeenCalledWith("t1");
  });

  it("links the upcoming events of the project to their detail", async () => {
    mockApi(() => Promise.resolve(PROGRESS), () => Promise.resolve([EVENT]));
    renderSummary();

    expect(await screen.findByRole("link", { name: "Presentación" })).toHaveAttribute("href", "/events/e1");
    const events = await card("Próximos eventos");
    expect(events.getByText("11 dic")).toBeInTheDocument();
    expect(events.getByText("Todo el día")).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith(expect.stringMatching(/from=.*linkType=Project&linkId=p1&limit=5/), expect.anything());
  });

  it("shows the empty state without tasks and hides the stages card without stages", async () => {
    mockApi(() => Promise.resolve(NO_TASKS));
    const { onCreateTask } = renderSummary();

    await userEvent.click(await screen.findByRole("button", { name: "Crear tarea" }));
    expect(onCreateTask).toHaveBeenCalled();
    expect(screen.getByText("No hay vencimientos próximos.")).toBeInTheDocument();
    expect(await screen.findByText("No hay eventos próximos vinculados a este proyecto.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Avance por etapa" })).not.toBeInTheDocument();
  });

  it("shows payments, logged time and budget without records", async () => {
    mockApi(() => Promise.resolve(PROGRESS));
    renderSummary();

    for (const name of ["Cobros", "Tiempo registrado", "Presupuesto"]) {
      expect((await card(name)).getByText("Sin registros")).toBeInTheDocument();
    }
  });

  it("shows the loading state, then an error that can be retried", async () => {
    let fail = true;
    mockApi(() => (fail ? Promise.reject(new Error("network")) : Promise.resolve(PROGRESS)));
    renderSummary();

    expect(screen.getByRole("status")).toHaveTextContent("Cargando…");
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar el resumen del proyecto.");

    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("33 %")).toBeInTheDocument();
  });

  it("keeps the rest of the summary when only the events fail", async () => {
    mockApi(() => Promise.resolve(PROGRESS), () => Promise.reject(new Error("network")));
    renderSummary();

    expect(await screen.findByText("No pudimos cargar los eventos.")).toBeInTheDocument();
    expect(screen.getByText("33 %")).toBeInTheDocument();
  });
});
