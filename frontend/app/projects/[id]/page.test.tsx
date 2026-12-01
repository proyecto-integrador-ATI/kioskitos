import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../services/apiError";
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
  dueDate: "2027-03-01",
  tags: [
    { id: "t1", name: "Branding" },
    { id: "t2", name: "Web" },
  ],
  stages: [],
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
  ...overrides,
});

const PROJECT_WITH_STAGES = {
  ...PROJECT,
  hasStages: true,
  stages: [stage({ id: "s1", name: "Diseño", status: "Finished" })],
};

/** Answers the project detail and the stage names; hands every POST to `post`. */
function mockApi(project: object, post: () => Promise<unknown> = () => new Promise(() => {})) {
  apiFetch.mockImplementation((url: string, init?: RequestInit) => {
    if (init?.method === "POST") return post();
    if (url === "/api/stage-names") return Promise.resolve([{ id: "n1", name: "Diseño" }]);
    return Promise.resolve(project);
  });
}

describe("ProjectPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    searchParams = new URLSearchParams();
  });

  it("links back to all projects when opened from the projects list", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    searchParams = new URLSearchParams("from=projects");
    apiFetch.mockResolvedValueOnce(PROJECT);

    render(<ProjectPage />);

    expect(await screen.findByRole("link", { name: /Volver/ })).toHaveAttribute("href", "/projects");
    expect(screen.getByRole("link", { name: /Volver/ })).toHaveTextContent("Volver a todos los proyectos");
  });

  it("redirects to login when there is no session", () => {
    render(<ProjectPage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("shows the project detail", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    apiFetch.mockResolvedValueOnce(PROJECT);

    render(<ProjectPage />);

    expect(await screen.findByRole("heading", { name: "Website" })).toBeInTheDocument();
    expect(screen.getByText("Planificación")).toBeInTheDocument();
    expect(screen.getByText("01/03/2027")).toBeInTheDocument();
    expect(screen.getByText("Branding, Web")).toBeInTheDocument();
    expect(screen.getByText("Corporate site")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Volver/ })).toHaveAttribute("href", "/clients/c1/projects");
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/projects/p1",
      expect.objectContaining({ headers: { Authorization: "Bearer jwt" } }),
    );
  });

  it("shows the stages in order with their status", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    apiFetch.mockResolvedValueOnce({
      ...PROJECT,
      hasStages: true,
      stages: [
        stage({ id: "s1", name: "Diseño", status: "Finished" }),
        stage({ id: "s2", name: "Desarrollo", position: 1, status: "Planning" }),
      ],
    });

    render(<ProjectPage />);

    const items = await screen.findAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "Diseño (Finalizado)",
      "Desarrollo (Planificación)",
    ]);
  });

  it("shows the filled details of each stage", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi({
      ...PROJECT_WITH_STAGES,
      stages: [
        stage({
          description: "Wireframes",
          estimatedHours: 12.5,
          dueDate: "2027-03-01",
          hasDeliverable: true,
        }),
      ],
    });

    render(<ProjectPage />);

    const item = await screen.findByRole("listitem");
    expect(within(item).getByText("12,5 h estimadas · Entrega: 01/03/2027 · Con entregable")).toBeInTheDocument();
    expect(within(item).getByText("Wireframes")).toBeInTheDocument();
  });

  it("offers to add a stage only to projects with stages", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi(PROJECT);

    render(<ProjectPage />);

    await screen.findByRole("heading", { name: "Website" });
    expect(screen.queryByRole("button", { name: "Agregar etapa" })).not.toBeInTheDocument();
  });

  it("adds a stage from the dialog and shows it at the end of the list", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi(PROJECT_WITH_STAGES, () =>
      Promise.resolve(stage({ id: "s2", name: "Desarrollo", position: 1, estimatedHours: 8 })),
    );

    render(<ProjectPage />);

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
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Diseño (Finalizado)",
      "Desarrollo (Planificación)8 h estimadas",
    ]);
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/projects/p1/stages",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows the backend error in the dialog and keeps it open", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi(PROJECT_WITH_STAGES, () =>
      Promise.reject(new ApiError(409, { status: 409, errorCode: "stage_already_exists" })),
    );

    render(<ProjectPage />);

    await userEvent.click(await screen.findByRole("button", { name: "Agregar etapa" }));
    const dialog = screen.getByRole("dialog", { name: "Agregar etapa" });
    await userEvent.type(within(dialog).getByRole("combobox", { name: "Tipo de etapa" }), "Desarrollo");
    await userEvent.click(within(dialog).getByRole("option", { name: "Crear «Desarrollo»" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Agregar etapa" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "El proyecto ya tiene una etapa de ese tipo. Elegí otro.",
    );
    expect(within(dialog).getByRole("combobox", { name: "Tipo de etapa" })).toHaveValue("Desarrollo");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(JSON.parse(apiFetch.mock.calls.find(([, init]) => init?.method === "POST")![1].body)).toEqual({
      stageName: "Desarrollo",
      status: "Planning",
      hasDeliverable: false,
    });
  });

  it("closes the dialog without adding anything when the user cancels", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi(PROJECT_WITH_STAGES);

    render(<ProjectPage />);

    await userEvent.click(await screen.findByRole("button", { name: "Agregar etapa" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(apiFetch).not.toHaveBeenCalledWith(
      "/api/projects/p1/stages",
      expect.anything(),
    );
  });

  it("shows an error when the project does not exist", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    apiFetch.mockRejectedValueOnce(new ApiError(404, null));

    render(<ProjectPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("El proyecto no existe.");
  });
});
