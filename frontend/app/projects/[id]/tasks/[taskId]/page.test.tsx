import { fireEvent, render, screen, within } from "@testing-library/react";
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
  plannings: [],
  tags: [{ id: "g1", name: "Web" }],
};

const EVENT = {
  id: "e1",
  title: "Revisión con el cliente",
  description: null,
  startsAt: "2027-02-25T00:00:00Z",
  endsAt: "2027-02-26T00:00:00Z",
  isAllDay: true,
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

  describe("planning", () => {
    const PAST = { id: "b1", startsAt: "2020-01-10T13:00:00Z", endsAt: "2020-01-10T15:00:00Z", isAllDay: false };
    const UPCOMING = { id: "b2", startsAt: "2099-03-02T00:00:00Z", endsAt: "2099-03-03T00:00:00Z", isAllDay: true };

    /** Answers like `answer`, plus the plannings endpoints: `plan` decides the result of a write. */
    function serveWith(
      plannings: unknown[],
      plan: () => Promise<unknown> = () => Promise.resolve({}),
      status = TASK.status,
    ) {
      apiFetch.mockImplementation((path: string) =>
        path.startsWith("/api/events")
          ? Promise.resolve([])
          : path.includes("/plannings")
            ? plan()
            : path.includes("/tasks/")
              ? Promise.resolve({ ...TASK, plannings, status })
              : Promise.resolve(PROJECT),
      );
    }

    const writes = () =>
      apiFetch.mock.calls
        .filter(([path]) => (path as string).includes("/plannings"))
        .map(([path, init]) => [path, init.method, JSON.parse(init.body)]);

    const taskLoads = () => apiFetch.mock.calls.filter(([path]) => path === "/api/projects/p1/tasks/t1").length;

    it("lists the blocks and says the task is to plan when it only has past ones", async () => {
      serveWith([PAST]);
      render(<TaskPage />);

      const section = within(await screen.findByRole("region", { name: "Planificación" }));
      expect(section.getByText("Por planificar")).toBeInTheDocument();
      expect(section.getByRole("button", { name: /^Mover el bloque del/ })).toBeInTheDocument();
      expect(section.getByRole("button", { name: /^Quitar el bloque del/ })).toBeInTheDocument();
    });

    it("does not say the task is to plan when it has a block from today on", async () => {
      serveWith([PAST, UPCOMING]);
      render(<TaskPage />);

      const section = within(await screen.findByRole("region", { name: "Planificación" }));
      expect(section.queryByText("Por planificar")).not.toBeInTheDocument();
      expect(section.getAllByRole("listitem")).toHaveLength(2);
      expect(section.getByText(/2 mar 2099 · Todo el día/)).toBeInTheDocument();
    });

    it.each(["Finished", "Discarded"])("does not say a %s task is to plan", async (status) => {
      serveWith([PAST], undefined, status);
      render(<TaskPage />);

      const section = within(await screen.findByRole("region", { name: "Planificación" }));
      expect(section.queryByText("Por planificar")).not.toBeInTheDocument();
    });

    it("plans the task for a whole day and reloads it", async () => {
      serveWith([]);
      render(<TaskPage />);
      await userEvent.click(await screen.findByRole("button", { name: "Planificar" }));

      const dialog = screen.getByRole("dialog", { name: "Planificar tarea" });
      expect(within(dialog).getByText("Wireframes")).toBeInTheDocument();
      fireEvent.change(within(dialog).getByLabelText("Fecha"), { target: { value: "2027-02-20" } });
      await userEvent.clear(within(dialog).getByLabelText("Hora de inicio (opcional)"));
      await userEvent.clear(within(dialog).getByLabelText("Hora de fin (opcional)"));
      const loads = taskLoads();
      await userEvent.click(within(dialog).getByRole("button", { name: "Planificar" }));

      expect(writes()).toEqual([
        [
          "/api/projects/p1/tasks/t1/plannings",
          "POST",
          { isAllDay: true, startsAt: "2027-02-20T00:00:00Z", endsAt: "2027-02-21T00:00:00Z" },
        ],
      ]);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(taskLoads()).toBeGreaterThan(loads);
    });

    it("keeps what was typed when the end is not after the start, or only one time is set", async () => {
      serveWith([]);
      render(<TaskPage />);
      await userEvent.click(await screen.findByRole("button", { name: "Planificar" }));
      const dialog = within(screen.getByRole("dialog", { name: "Planificar tarea" }));
      const start = dialog.getByLabelText("Hora de inicio (opcional)");
      const end = dialog.getByLabelText("Hora de fin (opcional)");

      await userEvent.clear(start);
      await userEvent.type(start, "10:00");
      await userEvent.clear(end);
      await userEvent.type(end, "09:30");
      await userEvent.click(dialog.getByRole("button", { name: "Planificar" }));

      expect(await dialog.findByText("La hora de fin tiene que ser posterior a la de inicio.")).toBeInTheDocument();
      expect(start).toHaveValue("10:00");
      expect(end).toHaveValue("09:30");

      await userEvent.clear(end);
      await userEvent.click(dialog.getByRole("button", { name: "Planificar" }));

      expect(await dialog.findByText(/Elegí la hora de fin, o borrá la de inicio/)).toBeInTheDocument();
      expect(writes()).toEqual([]);
    });

    it("shows the server error, keeps the data and lets the user cancel", async () => {
      serveWith([], () => Promise.reject(new ApiError(404, { errorCode: "task_not_found" } as never)));
      render(<TaskPage />);
      await userEvent.click(await screen.findByRole("button", { name: "Planificar" }));
      const dialog = within(screen.getByRole("dialog", { name: "Planificar tarea" }));
      fireEvent.change(dialog.getByLabelText("Fecha"), { target: { value: "2027-02-20" } });

      await userEvent.click(dialog.getByRole("button", { name: "Planificar" }));

      expect(await dialog.findByText("La tarea ya no existe. Actualizamos tu lista.")).toBeInTheDocument();
      expect(dialog.getByLabelText("Fecha")).toHaveValue("2027-02-20");

      await userEvent.click(dialog.getByRole("button", { name: "Cancelar" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
