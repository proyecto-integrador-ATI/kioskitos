import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../../services/apiError";
import EditProjectPage from "./page";

const replace = vi.fn();
const push = vi.fn();
const router = { replace, push }; // stable reference, like Next's real router
const apiFetch = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ id: "p1" }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../../../../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const PROJECT = {
  id: "p1",
  clientId: "c1",
  name: "Website",
  description: "Old description",
  objectives: null,
  scope: null,
  status: "Planning",
  hasStages: true,
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: null,
  dueDate: "2027-03-01",
  tags: [{ id: "t1", name: "Branding" }],
  stages: [{ id: "s1", name: "Diseño", status: "Planning" }],
  version: 4,
};

/** Answers each endpoint by path; `update` decides what the PUT does. */
function mockApi({
  get = () => Promise.resolve(PROJECT),
  update = () => Promise.resolve(PROJECT),
}: { get?: () => Promise<unknown>; update?: () => Promise<unknown> } = {}) {
  apiFetch.mockImplementation((path: string, init?: RequestInit) => {
    if (path === "/api/projects/p1") return init?.method === "PUT" ? update() : get();
    if (path === "/api/clients") {
      return Promise.resolve([
        { id: "c1", name: "Acme", industry: null, primaryContact: null },
        { id: "c2", name: "Globex", industry: null, primaryContact: null },
      ]);
    }
    if (path === "/api/tags") return Promise.resolve([{ id: "t1", name: "Branding" }]);
    return Promise.reject(new Error(`Unexpected call to ${path}`));
  });
}

const putCall = () =>
  apiFetch.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === "PUT");

describe("EditProjectPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("redirects to login when there is no session", () => {
    localStorage.clear();
    render(<EditProjectPage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("loads the current data without the stages section", async () => {
    mockApi();
    render(<EditProjectPage />);

    expect(await screen.findByLabelText("Nombre")).toHaveValue("Website");
    expect(screen.getByLabelText(/^Descripción/)).toHaveValue("Old description");
    expect(screen.getByLabelText("Cliente")).toHaveValue("c1");
    expect(screen.getByLabelText(/^Entrega/)).toHaveValue("2027-03-01");
    expect(screen.getByLabelText("Branding")).toBeChecked();
    expect(screen.queryByLabelText("El proyecto tiene etapas")).not.toBeInTheDocument();
  });

  it("saves the changes and goes back to the detail", async () => {
    mockApi();
    render(<EditProjectPage />);

    const name = await screen.findByLabelText("Nombre");
    await userEvent.clear(name);
    await userEvent.type(name, "App");
    await userEvent.clear(screen.getByLabelText(/^Descripción/));
    await userEvent.selectOptions(screen.getByLabelText("Cliente"), "Globex");
    await userEvent.selectOptions(screen.getByLabelText("Estado"), "En curso");
    await userEvent.click(screen.getByLabelText("Branding"));
    await userEvent.type(screen.getByLabelText("Nueva etiqueta"), "Web{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(JSON.parse(putCall()![1].body)).toEqual({
      clientId: "c2",
      name: "App",
      status: "InProgress",
      dueDate: "2027-03-01",
      tags: ["Web"],
      version: 4,
    });
    expect(push).toHaveBeenCalledWith("/projects/p1");
  });

  it("warns instead of saving when the project changed since the form was opened", async () => {
    mockApi({
      update: () =>
        Promise.reject(new ApiError(409, { status: 409, errorCode: "project_changed" })),
    });
    render(<EditProjectPage />);

    const name = await screen.findByLabelText("Nombre");
    await userEvent.clear(name);
    await userEvent.type(name, "App");
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El proyecto cambió mientras lo editabas. Recargá para ver los últimos datos.",
    );
    expect(name).toHaveValue("App");
    expect(push).not.toHaveBeenCalled();
  });

  it("saves a project with stages whose last stage was deleted", async () => {
    // Deleting the last stage leaves hasStages=true with no stages; the stages are hidden here,
    // so asking for one would block the save without a visible message.
    mockApi({ get: () => Promise.resolve({ ...PROJECT, stages: [] }) });
    render(<EditProjectPage />);

    const name = await screen.findByLabelText("Nombre");
    await userEvent.clear(name);
    await userEvent.type(name, "App");
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(JSON.parse(putCall()![1].body)).toMatchObject({ name: "App" });
    expect(push).toHaveBeenCalledWith("/projects/p1");
  });

  it("does not save without a name", async () => {
    mockApi();
    render(<EditProjectPage />);

    await userEvent.clear(await screen.findByLabelText("Nombre"));
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByText("El nombre es obligatorio.")).toBeInTheDocument();
    expect(putCall()).toBeUndefined();
  });

  it("keeps the typed data and shows a message when saving fails", async () => {
    mockApi({ update: () => Promise.reject(new ApiError(500, null)) });
    render(<EditProjectPage />);

    const name = await screen.findByLabelText("Nombre");
    await userEvent.clear(name);
    await userEvent.type(name, "App");
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos guardar los cambios. Probá de nuevo.",
    );
    expect(name).toHaveValue("App");
    expect(push).not.toHaveBeenCalled();
  });

  it("offers to cancel back to the detail", async () => {
    mockApi();
    render(<EditProjectPage />);

    expect(await screen.findByRole("link", { name: "Cancelar" })).toHaveAttribute("href", "/projects/p1");
  });

  it("says when the project does not exist", async () => {
    mockApi({ get: () => Promise.reject(new ApiError(404, null)) });
    render(<EditProjectPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("No encontramos este proyecto.");
  });
});