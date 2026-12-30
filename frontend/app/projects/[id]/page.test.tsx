import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../services/apiError";
import { setNotice, takeNotice } from "../../../services/notice";
import ProjectPage from "./page";

const replace = vi.fn();
const router = { replace }; // stable reference, like Next's real router
const apiFetch = vi.fn();
let searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ id: "p1" }),
  useSearchParams: () => searchParams,
}));
vi.mock("../../../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const PROJECT = {
  id: "p1",
  clientId: "c1",
  name: "Website",
  description: "Corporate site",
  objectives: null,
  scope: null,
  status: "Planning",
  hasStages: false,
  createdAt: "2026-11-21T18:00:00Z",
  updatedAt: null,
  dueDate: "2027-03-01",
  tags: [
    { id: "t1", name: "Branding" },
    { id: "t2", name: "Web" },
  ],
  stages: [],
  version: 2,
};

const stage = (overrides: Record<string, unknown>) => ({
  id: "s1",
  name: "Diseño",
  position: 0,
  description: null,
  status: "Planning",
  estimatedHours: null,
  dueDate: null,
  hasDeliverable: false,
  taskCount: 0,
  ...overrides,
});

const PROJECT_WITH_STAGES = {
  ...PROJECT,
  hasStages: true,
  stages: [stage({ id: "s1", name: "Diseño", status: "Finished" })],
};

const TASK = {
  id: "t1",
  stageId: null,
  name: "Wireframes",
  status: "InProgress",
  estimatedHours: 4,
  loggedHours: 0,
  priority: "Medium",
  createdAt: "2026-11-21T18:00:00Z",
  dueDate: null,
  hasDeliverable: false,
  tags: [],
};

type Handlers = {
  post?: () => Promise<unknown>;
  put?: (body: Record<string, unknown>) => Promise<unknown>;
  patch?: (url: string, body: Record<string, unknown>) => Promise<unknown>;
  tasks?: unknown[];
  events?: unknown[];
};

/**
 * Answers by URL: the project, its client, its tasks, a task detail and the stage names.
 * Every POST goes to `post`, every PUT to `put` and every PATCH to `patch`.
 */
function mockApi(
  project: object,
  { post = () => new Promise(() => {}), put, patch, tasks = [], events = [] }: Handlers = {},
) {
  apiFetch.mockImplementation((url: string, init?: RequestInit) => {
    if (init?.method === "POST") return post();
    if (init?.method === "PUT") return put ? put(JSON.parse(String(init.body))) : new Promise(() => {});
    if (init?.method === "PATCH") {
      return patch ? patch(url, JSON.parse(String(init.body))) : new Promise(() => {});
    }
    if (url.startsWith("/api/events")) return Promise.resolve(events);
    if (url === "/api/stage-names") return Promise.resolve([{ id: "n1", name: "Diseño" }]);
    if (url === "/api/clients/c1") return Promise.resolve({ id: "c1", name: "Acme", contacts: [] });
    if (url.startsWith("/api/projects/p1/tasks/")) return Promise.resolve({ ...TASK, description: null, comments: null, plannings: [] });
    if (url.startsWith("/api/projects/p1/tasks")) return Promise.resolve(tasks);
    if (url === "/api/projects/p1/summary") return Promise.resolve(PROGRESS);
    if (url === "/api/projects/p1") return Promise.resolve(project);
    return Promise.reject(new Error(`Unexpected ${url}`));
  });
}

const PROGRESS = {
  tasks: {
    finished: 0,
    total: 1,
    percentage: 0,
    byStatus: [
      { status: "InProgress", count: 1 },
      { status: "Discarded", count: 0 },
    ],
  },
  stages: [],
  upcomingTasks: [{ id: "t1", name: "Wireframes", stageName: null, dueDate: "2020-01-05" }],
};

const openTasksTab = async () => userEvent.click(await screen.findByRole("tab", { name: "Etapas y tareas" }));

const breadcrumb = () => within(screen.getByRole("navigation", { name: "Ruta" }));

describe("ProjectPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("kioskitos_token", "jwt");
    searchParams = new URLSearchParams();
    takeNotice();
  });

  it("redirects to login when there is no session", () => {
    localStorage.clear();
    render(<ProjectPage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("shows the project header with its client and due date", async () => {
    mockApi(PROJECT);

    render(<ProjectPage />);

    expect(await screen.findByRole("heading", { level: 1, name: "Website" })).toBeInTheDocument();
    expect(screen.getByLabelText("Estado del proyecto")).toHaveValue("Planning");
    expect(await screen.findByText("Acme · Entrega: 1 mar 2027")).toBeInTheDocument();
    expect(breadcrumb().getByRole("link", { name: "Acme" })).toHaveAttribute("href", "/clients/c1");
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/projects/p1",
      expect.objectContaining({ headers: { Authorization: "Bearer jwt" } }),
    );
  });

  it("goes back to all projects when opened from the projects list", async () => {
    searchParams = new URLSearchParams("from=projects");
    mockApi(PROJECT);

    render(<ProjectPage />);

    await screen.findByRole("heading", { level: 1, name: "Website" });
    expect(breadcrumb().getByRole("link", { name: "Proyectos" })).toHaveAttribute("href", "/projects");
  });

  it("opens on the Resumen tab, from which a task opens in the side panel", async () => {
    mockApi(PROJECT);

    render(<ProjectPage />);

    expect(await screen.findByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(await screen.findByRole("button", { name: "Wireframes" }));
    expect(screen.getByRole("complementary", { name: "Detalle de la tarea" })).toBeInTheDocument();
  });

  it("shows the general data in the Información tab", async () => {
    mockApi(PROJECT);

    render(<ProjectPage />);

    await userEvent.click(await screen.findByRole("tab", { name: "Información" }));

    expect(screen.getByRole("tab", { name: "Información" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Corporate site")).toBeInTheDocument();
    const tags = within(screen.getByRole("list", { name: "Etiquetas" }));
    expect(tags.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Branding", "Web"]);
  });

  it("shows the events of the project, its stages and tasks in the Eventos tab", async () => {
    mockApi(PROJECT, {
      events: [
        {
          id: "e1",
          title: "Entrega de wireframes",
          description: null,
          startsAt: "2026-12-22T00:00:00Z",
          endsAt: "2026-12-23T00:00:00Z",
          isAllDay: true,
          link: { type: "Task", id: "t1", name: "Wireframes", projectId: "p1" },
          syncStatus: "Synced",
          syncError: null,
          googleEventId: "g1",
          createdAt: "2026-12-07T12:00:00Z",
          updatedAt: "2026-12-07T12:00:00Z",
        },
      ],
    });

    render(<ProjectPage />);
    await userEvent.click(await screen.findByRole("tab", { name: "Eventos" }));

    const card = await screen.findByRole("article", { name: "Entrega de wireframes" });
    expect(within(card).getByRole("link", { name: "Wireframes" })).toHaveAttribute("href", "/projects/p1/tasks/t1");
    expect(apiFetch).toHaveBeenCalledWith("/api/events?linkType=Project&linkId=p1", expect.anything());
  });

  it("changes only the project status from the badge", async () => {
    const put = vi.fn();
    const patch = vi.fn((_url: string, body: Record<string, unknown>) =>
      Promise.resolve({ ...PROJECT, status: body.status, version: 3 }),
    );
    mockApi(PROJECT, { put, patch });

    render(<ProjectPage />);

    await userEvent.selectOptions(await screen.findByLabelText("Estado del proyecto"), "InProgress");

    await vi.waitFor(() => expect(screen.getByLabelText("Estado del proyecto")).toHaveValue("InProgress"));
    // Only the status is sent, so edits saved from another tab are not overwritten.
    expect(patch).toHaveBeenCalledWith("/api/projects/p1/status", { status: "InProgress" });
    expect(put).not.toHaveBeenCalled();
  });

  it("keeps the previous status and shows a message when the change fails", async () => {
    mockApi(PROJECT, { patch: () => Promise.reject(new Error("network")) });

    render(<ProjectPage />);

    await userEvent.selectOptions(await screen.findByLabelText("Estado del proyecto"), "InProgress");

    expect(await screen.findByText("No pudimos cambiar el estado del proyecto. Probá de nuevo.")).toBeInTheDocument();
    expect(screen.getByLabelText("Estado del proyecto")).toHaveValue("Planning");
  });

  it("links to the edit form, keeping the origin list", async () => {
    searchParams = new URLSearchParams("from=projects");
    mockApi(PROJECT);

    render(<ProjectPage />);

    expect(await screen.findByRole("link", { name: "Editar proyecto" })).toHaveAttribute(
      "href",
      "/projects/p1/edit?from=projects",
    );
  });

  it("shows the stages in order with their status and details", async () => {
    mockApi({
      ...PROJECT,
      hasStages: true,
      stages: [
        stage({
          id: "s1",
          name: "Diseño",
          status: "Finished",
          estimatedHours: 12.5,
          dueDate: "2027-03-01",
          hasDeliverable: true,
          taskCount: 2,
        }),
        stage({ id: "s2", name: "Desarrollo", position: 1, status: "Planning" }),
      ],
    });

    render(<ProjectPage />);
    await openTasksTab();

    const headings = await screen.findAllByRole("heading", { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual(["Diseño", "Desarrollo"]);
    expect(screen.getByRole("link", { name: "Diseño" })).toHaveAttribute("href", "/projects/p1/stages/s1");
    expect(screen.getByText("2 tareas · 12,5 h estimadas · Entrega 1 mar · Con entregable")).toBeInTheDocument();
    expect(screen.getByText("0 tareas")).toBeInTheDocument();
  });

  it("shows the project's tasks as post-its and opens one in the side panel", async () => {
    mockApi(PROJECT, { tasks: [TASK] });

    render(<ProjectPage />);
    await openTasksTab();

    await userEvent.click(await screen.findByRole("button", { name: "Wireframes" }));

    const panel = within(screen.getByRole("complementary", { name: "Detalle de la tarea" }));
    expect(await panel.findByRole("heading", { name: "Wireframes" })).toBeInTheDocument();
    expect(panel.getByText("Acme · Website")).toBeInTheDocument();

    await userEvent.click(panel.getByRole("button", { name: "Cerrar tarea" }));
    expect(screen.queryByRole("complementary", { name: "Detalle de la tarea" })).not.toBeInTheDocument();
  });

  it("shows an empty state when the project has no tasks", async () => {
    mockApi(PROJECT);

    render(<ProjectPage />);
    await openTasksTab();

    expect(await screen.findByText("Todavía no hay tareas.")).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/tasks", expect.anything());
  });

  it("opens the new task dialog from the header", async () => {
    mockApi(PROJECT);

    render(<ProjectPage />);

    await screen.findByText("Acme · Entrega: 1 mar 2027");
    await userEvent.click(screen.getByRole("button", { name: "Nueva tarea" }));

    const dialog = within(screen.getByRole("dialog", { name: "Nueva tarea" }));
    expect(dialog.getByLabelText("Proyecto")).toHaveValue("Website · Acme");
    expect(dialog.getByRole("link", { name: "Agregar más detalles" })).toHaveAttribute(
      "href",
      expect.stringContaining("/projects/p1/tasks/new"),
    );
  });

  it("offers to add a stage only to projects with stages", async () => {
    mockApi(PROJECT);

    render(<ProjectPage />);
    await openTasksTab();

    await screen.findByRole("heading", { level: 1, name: "Website" });
    expect(screen.queryByRole("button", { name: "Agregar etapa" })).not.toBeInTheDocument();
  });

  it("shows an empty state with access to add a stage when a project with stages has none", async () => {
    mockApi({ ...PROJECT, hasStages: true, stages: [] });

    render(<ProjectPage />);
    await openTasksTab();

    expect(await screen.findByText("Todavía no hay etapas.")).toBeInTheDocument();
    expect(screen.queryByText("Todavía no hay tareas.")).not.toBeInTheDocument();
    // The tasks are not requested: there is no stage to hold them.
    expect(apiFetch).not.toHaveBeenCalledWith("/api/projects/p1/tasks", expect.anything());

    await userEvent.click(screen.getByRole("button", { name: "Agregar etapa" }));
    expect(screen.getByRole("dialog", { name: "Agregar etapa" })).toBeInTheDocument();
  });

  it("bumps the stage's task count when a task is created from the dialog", async () => {
    mockApi(PROJECT_WITH_STAGES, {
      post: () => Promise.resolve({ ...TASK, id: "t2", stageId: "s1", name: "Logo", status: "Planning" }),
    });

    render(<ProjectPage />);
    await openTasksTab();

    expect(await screen.findByText("0 tareas")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Nueva tarea en Diseño" }));
    const dialog = within(screen.getByRole("dialog", { name: "Nueva tarea" }));
    await userEvent.type(dialog.getByLabelText("Nombre"), "Logo");
    await userEvent.click(dialog.getByRole("button", { name: "Crear tarea" }));

    expect(await screen.findByText("1 tarea")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Creamos la tarea «Logo».");
  });

  it("adds a stage from the dialog and shows it at the end", async () => {
    mockApi(PROJECT_WITH_STAGES, {
      post: () => Promise.resolve(stage({ id: "s2", name: "Desarrollo", position: 1, estimatedHours: 8 })),
    });

    render(<ProjectPage />);
    await openTasksTab();

    await userEvent.click(await screen.findByRole("button", { name: "Agregar etapa" }));
    const dialog = screen.getByRole("dialog", { name: "Agregar etapa" });

    // The type the project already has cannot be picked again.
    await userEvent.click(within(dialog).getByRole("combobox", { name: "Tipo de etapa" }));
    expect(
      await within(dialog).findByRole("option", { name: "Diseño (ya está en el proyecto)" }),
    ).toHaveAttribute("aria-disabled", "true");

    await userEvent.type(within(dialog).getByRole("combobox", { name: "Tipo de etapa" }), "Desarrollo");
    await userEvent.click(within(dialog).getByRole("option", { name: "Crear «Desarrollo»" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Agregar etapa" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Agregamos la etapa «Desarrollo».");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Diseño", "Desarrollo"]);
    expect(screen.getByText("0 tareas · 8 h estimadas")).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/stages", expect.objectContaining({ method: "POST" }));
  });

  it("shows the backend error in the dialog and keeps it open", async () => {
    mockApi(PROJECT_WITH_STAGES, {
      post: () => Promise.reject(new ApiError(409, { status: 409, errorCode: "stage_already_exists" })),
    });

    render(<ProjectPage />);
    await openTasksTab();

    await userEvent.click(await screen.findByRole("button", { name: "Agregar etapa" }));
    const dialog = screen.getByRole("dialog", { name: "Agregar etapa" });
    await userEvent.type(within(dialog).getByRole("combobox", { name: "Tipo de etapa" }), "Desarrollo");
    await userEvent.click(within(dialog).getByRole("option", { name: "Crear «Desarrollo»" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Agregar etapa" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "El proyecto ya tiene una etapa de ese tipo. Elegí otro.",
    );
    expect(within(dialog).getByRole("combobox", { name: "Tipo de etapa" })).toHaveValue("Desarrollo");
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(1);
    expect(JSON.parse(apiFetch.mock.calls.find(([, init]) => init?.method === "POST")![1].body)).toEqual({
      stageName: "Desarrollo",
      status: "Planning",
      hasDeliverable: false,
    });
  });

  it("closes the dialog without adding anything when the user cancels", async () => {
    mockApi(PROJECT_WITH_STAGES);

    render(<ProjectPage />);
    await openTasksTab();

    await userEvent.click(await screen.findByRole("button", { name: "Agregar etapa" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalledWith("/api/projects/p1/stages", expect.anything());
  });

  it("shows an error when the project does not exist", async () => {
    apiFetch.mockRejectedValueOnce(new ApiError(404, null));

    render(<ProjectPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("El proyecto no existe.");
  });

  it("shows the notice left by another page", async () => {
    setNotice('Creamos la tarea "Wireframes".');
    mockApi(PROJECT);

    render(<ProjectPage />);

    expect(await screen.findByText('Creamos la tarea "Wireframes".')).toBeInTheDocument();
  });
});
