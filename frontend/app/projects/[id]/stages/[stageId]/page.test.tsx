import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import StagePage from "./page";

const replace = vi.fn();
const router = { replace };
const apiFetch = vi.fn();
let params = { id: "p1", stageId: "s2" };

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => params,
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
  stages: [
    { id: "s1", name: "Diseño", status: "Finished" },
    { id: "s2", name: "Desarrollo", status: "InProgress" },
  ],
};

describe("StagePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    params = { id: "p1", stageId: "s2" };
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("redirects to login when there is no session", () => {
    localStorage.clear();
    render(<StagePage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("shows the stage with its tasks and a link to create one in it", async () => {
    apiFetch
      .mockResolvedValueOnce(PROJECT)
      .mockResolvedValueOnce([
        {
          id: "t1",
          stageId: "s2",
          name: "Landing",
          status: "Planning",
          estimatedHours: null,
          loggedHours: 0,
          createdAt: "",
          dueDate: null,
          hasDeliverable: false,
          tags: [],
        },
      ]);

    render(<StagePage />);

    expect(await screen.findByRole("heading", { name: "Desarrollo" })).toBeInTheDocument();
    expect(screen.getByText("Estado: En curso")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nueva tarea" })).toHaveAttribute(
      "href",
      "/projects/p1/tasks/new?stageId=s2",
    );
    expect(screen.getByRole("link", { name: /Volver/ })).toHaveAttribute("href", "/projects/p1");
    expect(await screen.findByRole("link", { name: "Landing" })).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/stages/s2/tasks", expect.anything());
  });

  it("shows an error when the stage is not in the project", async () => {
    params = { id: "p1", stageId: "unknown" };
    apiFetch.mockResolvedValueOnce(PROJECT);

    render(<StagePage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("La etapa no existe.");
  });
});
