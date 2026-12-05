import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../services/apiError";
import ProjectsPage from "./page";

const replace = vi.fn();
const router = { replace };
const apiFetch = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("../../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const WEBSITE = {
  id: "p1",
  clientId: "c1",
  clientName: "Acme",
  name: "Website",
  status: "InProgress",
  createdAt: "2026-11-01T10:00:00Z",
  dueDate: "2027-03-01",
  tags: [
    { id: "t1", name: "Branding" },
    { id: "t2", name: "web" },
  ],
};
const BARE = {
  id: "p2",
  clientId: "c2",
  clientName: "Globex",
  name: "Logo",
  status: "Planning",
  createdAt: "2026-10-01T10:00:00Z",
  dueDate: null,
  tags: [],
};

describe("ProjectsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("goes to login when there is no token", () => {
    localStorage.clear();
    render(<ProjectsPage />);

    expect(replace).toHaveBeenCalledWith("/login");
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("shows a loading state while the projects load", () => {
    apiFetch.mockReturnValueOnce(new Promise(() => {}));
    render(<ProjectsPage />);

    expect(screen.getByRole("status")).toHaveTextContent("Cargando proyectos…");
  });

  it("lists the projects with their client, status, due date and tags", async () => {
    apiFetch.mockResolvedValueOnce([WEBSITE]);
    render(<ProjectsPage />);

    const link = await screen.findByRole("link", { name: "Website" });
    expect(link).toHaveAttribute("href", "/projects/p1?from=projects");
    const row = within(link.closest("li")!);
    expect(row.getByRole("link", { name: "Acme" })).toHaveAttribute("href", "/clients/c1");
    expect(row.getByText("En curso")).toBeInTheDocument();
    expect(row.getByText("1 mar")).toBeInTheDocument();
    const tags = within(row.getByRole("list", { name: "Etiquetas" }));
    expect(tags.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Branding", "web"]);
    expect(apiFetch).toHaveBeenCalledWith("/api/projects", expect.anything());
  });

  it("shows a placeholder without due date and no tag list without tags", async () => {
    apiFetch.mockResolvedValueOnce([BARE]);
    render(<ProjectsPage />);

    const row = within((await screen.findByRole("link", { name: "Logo" })).closest("li")!);
    expect(row.getByText("Sin fecha")).toBeInTheDocument();
    expect(row.queryByRole("list", { name: "Etiquetas" })).not.toBeInTheDocument();
  });

  it("hides finished and discarded projects by default and filters by status", async () => {
    apiFetch.mockResolvedValueOnce([WEBSITE, { ...BARE, status: "Finished" }]);
    render(<ProjectsPage />);

    await screen.findByRole("link", { name: "Website" });
    expect(screen.queryByRole("link", { name: "Logo" })).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Estado"), "Finished");
    expect(screen.getByRole("link", { name: "Logo" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Website" })).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Estado"), "Todos los estados");
    expect(screen.getByRole("link", { name: "Logo" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Website" })).toBeInTheDocument();
  });

  it("filters by client and by name", async () => {
    apiFetch.mockResolvedValueOnce([WEBSITE, BARE]);
    render(<ProjectsPage />);
    await screen.findByRole("link", { name: "Website" });

    await userEvent.selectOptions(screen.getByLabelText("Cliente"), "Globex");
    expect(screen.queryByRole("link", { name: "Website" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Logo" })).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Cliente"), "Todos los clientes");
    await userEvent.type(screen.getByLabelText("Buscar"), "web");
    expect(screen.getByRole("link", { name: "Website" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Logo" })).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Buscar"), "zzz");
    expect(screen.getByText("No hay proyectos que coincidan con los filtros.")).toBeInTheDocument();
  });

  it("shows an empty state with a link to create a project when there are clients", async () => {
    apiFetch.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "c1", name: "Luna Café" }]);
    render(<ProjectsPage />);

    expect(await screen.findByText("Todavía no tenés proyectos.")).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/clients", expect.anything());
    expect(screen.getByRole("link", { name: "Crear proyecto" })).toHaveAttribute("href", "/projects/new");
    expect(screen.getByRole("link", { name: "Nuevo proyecto" })).toHaveAttribute("href", "/projects/new");
  });

  it("invites to register a client first when there are no projects nor clients", async () => {
    apiFetch.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    render(<ProjectsPage />);

    expect(await screen.findByText("Todavía no tenés proyectos.")).toBeInTheDocument();
    expect(
      screen.getByText("Cada proyecto pertenece a un cliente: empezá registrando el primero."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Registrar cliente" })).toHaveAttribute("href", "/clients/new");
    expect(screen.queryByRole("link", { name: "Crear proyecto" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Nuevo proyecto" })).not.toBeInTheDocument();
  });

  it("shows an error and retries loading", async () => {
    apiFetch.mockRejectedValueOnce(new ApiError(500, null)).mockResolvedValueOnce([WEBSITE]);
    render(<ProjectsPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar los proyectos.");

    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("link", { name: "Website" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
