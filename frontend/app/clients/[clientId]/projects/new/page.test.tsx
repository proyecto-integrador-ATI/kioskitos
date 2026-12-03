import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../../../services/apiError";
import NewProjectPage from "./page";

const replace = vi.fn();
const push = vi.fn();
const router = { replace, push }; // stable reference, like Next's real router
const apiFetch = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ clientId: "c1" }),
}));
vi.mock("../../../../../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

/** Answers each endpoint by path; `create` decides what POST /api/projects does. */
function mockApi(create: () => Promise<unknown> = () => Promise.resolve({ id: "p1" })) {
  apiFetch.mockImplementation((path: string) => {
    if (path === "/api/tags") return Promise.resolve([{ id: "t1", name: "Branding" }]);
    if (path === "/api/stage-names") return Promise.resolve([{ id: "s1", name: "Diseño" }]);
    if (path === "/api/projects") return create();
    return Promise.reject(new Error(`Unexpected call to ${path}`));
  });
}

const sentBody = () =>
  JSON.parse(apiFetch.mock.calls.find(([path]) => path === "/api/projects")![1].body);

const dialog = () => screen.getByRole("dialog");
const stageItems = () =>
  within(screen.getByRole("region", { name: "Etapas" }))
    .queryAllByRole("listitem")
    .map((li) => li.firstChild!.textContent);

/** Opens the stage dialog, creates or picks the type, lets `fill` set other fields, and saves. */
async function addStage(type: string, fill: () => Promise<void> = async () => {}) {
  await userEvent.click(screen.getByRole("button", { name: "Agregar etapa" }));
  const combobox = within(dialog()).getByRole("combobox", { name: "Tipo de etapa" });
  await userEvent.type(combobox, type);
  const existing = within(dialog()).queryByRole("option", { name: type });
  await userEvent.click(existing ?? within(dialog()).getByRole("option", { name: `Crear «${type}»` }));
  await fill();
  await userEvent.click(within(dialog()).getByRole("button", { name: "Agregar etapa" }));
}

describe("NewProjectPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("redirects to login when there is no session", () => {
    render(<NewProjectPage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("creates a project without stages and goes to its detail", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi();
    render(<NewProjectPage />);

    await userEvent.type(screen.getByLabelText("Nombre *"), "  Website ");
    await userEvent.type(screen.getByLabelText("Objetivos"), "Launch");
    await userEvent.selectOptions(screen.getByLabelText("Estado"), "En curso");
    await userEvent.click(await screen.findByLabelText("Branding"));
    await userEvent.type(screen.getByLabelText("Nueva etiqueta"), "Web{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Crear proyecto" }));

    expect(apiFetch).toHaveBeenCalledWith(
      "/api/projects",
      expect.objectContaining({ method: "POST", headers: { Authorization: "Bearer jwt" } }),
    );
    expect(sentBody()).toEqual({
      clientId: "c1",
      name: "Website",
      objectives: "Launch",
      hasStages: false,
      status: "InProgress",
      tags: ["Branding", "Web"],
      stages: [],
    });
    expect(push).toHaveBeenCalledWith("/projects/p1");
  });

  it("creates a project with its stages and their details, in order", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi();
    render(<NewProjectPage />);

    await userEvent.type(screen.getByLabelText("Nombre *"), "App");
    await userEvent.click(screen.getByLabelText("El proyecto tiene etapas"));
    await addStage("Diseño", async () => {
      await userEvent.type(within(dialog()).getByLabelText("Horas estimadas"), "12,5");
      await userEvent.click(within(dialog()).getByLabelText("Tiene entregable para el cliente"));
    });
    await addStage("Desarrollo", async () => {
      await userEvent.type(within(dialog()).getByLabelText("Descripción"), "Front y back");
      await userEvent.selectOptions(within(dialog()).getByLabelText("Estado"), "InProgress");
    });

    // Nothing is sent until the project is created.
    expect(apiFetch).not.toHaveBeenCalledWith("/api/projects", expect.anything());
    expect(stageItems()).toEqual([
      "1. Diseño (Planificación)12,5 h estimadas · Con entregable",
      "2. Desarrollo (En curso)Front y back",
    ]);

    await userEvent.click(screen.getByRole("button", { name: "Crear proyecto" }));

    expect(sentBody()).toMatchObject({
      hasStages: true,
      stages: [
        { stageName: "Diseño", status: "Planning", estimatedHours: 12.5, hasDeliverable: true },
        { stageName: "Desarrollo", description: "Front y back", status: "InProgress", hasDeliverable: false },
      ],
    });
    expect(push).toHaveBeenCalledWith("/projects/p1");
  });

  it("does not let a stage type repeat, even a new one", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi();
    render(<NewProjectPage />);

    await userEvent.click(screen.getByLabelText("El proyecto tiene etapas"));
    await addStage("Investigación");
    await userEvent.click(screen.getByRole("button", { name: "Agregar etapa" }));
    await userEvent.type(within(dialog()).getByRole("combobox", { name: "Tipo de etapa" }), "investigación");

    expect(
      within(dialog()).getByRole("option", { name: "Investigación (ya está en el proyecto)" }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(within(dialog()).queryByRole("option", { name: /Crear/ })).not.toBeInTheDocument();
  });

  it("edits a stage with its data loaded in the dialog", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi();
    render(<NewProjectPage />);

    await userEvent.click(screen.getByLabelText("El proyecto tiene etapas"));
    await addStage("Diseño", async () => {
      await userEvent.type(within(dialog()).getByLabelText("Descripción"), "Wireframes");
    });
    await userEvent.click(screen.getByRole("button", { name: "Editar la etapa Diseño" }));

    expect(within(dialog()).getByRole("heading", { name: "Editar etapa" })).toBeInTheDocument();
    // Its own type is not blocked while editing it.
    expect(within(dialog()).getByRole("combobox", { name: "Tipo de etapa" })).toHaveValue("Diseño");
    expect(within(dialog()).getByLabelText("Descripción")).toHaveValue("Wireframes");

    await userEvent.selectOptions(within(dialog()).getByLabelText("Estado"), "Finished");
    await userEvent.click(within(dialog()).getByRole("button", { name: "Guardar cambios" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(stageItems()).toEqual(["1. Diseño (Finalizado)Wireframes"]);
  });

  it("removes a stage", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi();
    render(<NewProjectPage />);

    await userEvent.click(screen.getByLabelText("El proyecto tiene etapas"));
    await addStage("Diseño");
    await addStage("Desarrollo");
    await userEvent.click(screen.getByRole("button", { name: "Quitar la etapa Diseño" }));

    expect(stageItems()).toEqual(["1. Desarrollo (Planificación)"]);
  });

  it("closes the stage dialog without adding anything when the user cancels", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi();
    render(<NewProjectPage />);

    await userEvent.click(screen.getByLabelText("El proyecto tiene etapas"));
    await userEvent.click(screen.getByRole("button", { name: "Agregar etapa" }));
    await userEvent.click(within(dialog()).getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Todavía no agregaste etapas.")).toBeInTheDocument();
  });

  it("leaves the form empty after creating, since Next keeps the page alive", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi();
    render(<NewProjectPage />);

    await userEvent.type(screen.getByLabelText("Nombre *"), "App");
    await userEvent.selectOptions(screen.getByLabelText("Estado"), "En curso");
    await userEvent.click(await screen.findByLabelText("Branding"));
    await userEvent.click(screen.getByLabelText("El proyecto tiene etapas"));
    await addStage("Diseño");
    await userEvent.click(screen.getByRole("button", { name: "Crear proyecto" }));

    expect(push).toHaveBeenCalledWith("/projects/p1");
    expect(screen.getByLabelText("Nombre *")).toHaveValue("");
    expect(screen.getByLabelText("Estado")).toHaveValue("Planning");
    expect(screen.getByLabelText("Branding")).not.toBeChecked();
    expect(screen.getByLabelText("El proyecto tiene etapas")).not.toBeChecked();

    await userEvent.click(screen.getByLabelText("El proyecto tiene etapas"));
    expect(screen.getByText("Todavía no agregaste etapas.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear proyecto" })).toBeEnabled();
  });

  it("asks for at least one stage when the project has stages", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi();
    render(<NewProjectPage />);

    await userEvent.type(screen.getByLabelText("Nombre *"), "App");
    await userEvent.click(screen.getByLabelText("El proyecto tiene etapas"));
    await userEvent.click(screen.getByRole("button", { name: "Crear proyecto" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Agregá al menos una etapa.");
    expect(apiFetch).not.toHaveBeenCalledWith("/api/projects", expect.anything());

    await addStage("Diseño");

    expect(screen.queryByText("Agregá al menos una etapa.")).not.toBeInTheDocument();
  });

  it("does not send the stages when the project ends up without stages", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi();
    render(<NewProjectPage />);

    await userEvent.type(screen.getByLabelText("Nombre *"), "App");
    await userEvent.click(screen.getByLabelText("El proyecto tiene etapas"));
    await addStage("Diseño");
    await userEvent.click(screen.getByLabelText("El proyecto tiene etapas"));
    await userEvent.click(screen.getByRole("button", { name: "Crear proyecto" }));

    expect(sentBody()).toMatchObject({ hasStages: false, stages: [] });
  });

  it("requires a name", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi();
    render(<NewProjectPage />);

    await userEvent.type(screen.getByLabelText("Nombre *"), "   ");
    await userEvent.click(screen.getByRole("button", { name: "Crear proyecto" }));

    expect(await screen.findByText("El nombre es obligatorio.")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre *")).toHaveAttribute("aria-invalid", "true");
    expect(apiFetch).not.toHaveBeenCalledWith("/api/projects", expect.anything());
  });

  it("keeps the typed data when saving fails", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi(() => Promise.reject(new Error("network")));
    render(<NewProjectPage />);

    await userEvent.type(screen.getByLabelText("Nombre *"), "Website");
    await userEvent.type(screen.getByLabelText("Alcance"), "Landing");
    await userEvent.click(screen.getByRole("button", { name: "Crear proyecto" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos crear el proyecto.");
    expect(screen.getByLabelText("Nombre *")).toHaveValue("Website");
    expect(screen.getByLabelText("Alcance")).toHaveValue("Landing");
    expect(screen.getByRole("button", { name: "Crear proyecto" })).toBeEnabled();
  });

  it("shows a friendly message when the client does not exist", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    mockApi(() => Promise.reject(new ApiError(404, { errorCode: "client_not_found" })));
    render(<NewProjectPage />);

    await userEvent.type(screen.getByLabelText("Nombre *"), "Website");
    await userEvent.click(screen.getByRole("button", { name: "Crear proyecto" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("El cliente no existe.");
    expect(push).not.toHaveBeenCalled();
  });
});
