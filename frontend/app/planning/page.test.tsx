import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

const EVENT = {
  id: "e1",
  title: "Reunión con Luna Café",
  description: null,
  startsAt: "2026-12-22T13:00:00Z",
  endsAt: "2026-12-22T14:00:00Z",
  isAllDay: false,
  isDone: false,
  link: null,
  syncStatus: "Synced",
  syncError: null,
  googleEventId: "g1",
  createdAt: "2026-12-07T12:00:00Z",
  updatedAt: "2026-12-07T12:00:00Z",
};

describe("PlanningPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("redirects to login when there is no session", () => {
    localStorage.clear();
    render(<PlanningPage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("lists the upcoming events and marks Planificación in the sidebar", async () => {
    apiFetch.mockResolvedValue([EVENT]);

    render(<PlanningPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Planificación" })).toBeInTheDocument();
    const section = within(screen.getByRole("region", { name: "Próximos eventos" }));
    expect(await section.findByRole("article", { name: "Reunión con Luna Café" })).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith(expect.stringMatching(/^\/api\/events\?from=/), expect.anything());
    expect(screen.getByRole("link", { name: "Planificación" })).toHaveAttribute("aria-current", "page");
  });

  it("shows an empty state when there are no upcoming events", async () => {
    apiFetch.mockResolvedValue([]);

    render(<PlanningPage />);

    expect(await screen.findByText("No tenés eventos próximos")).toBeInTheDocument();
  });

  it("opens the new event dialog", async () => {
    apiFetch.mockResolvedValue([]);
    render(<PlanningPage />);
    await screen.findByText("No tenés eventos próximos");

    await userEvent.click(screen.getByRole("button", { name: "Nuevo evento" }));

    expect(screen.getByRole("dialog", { name: "Nuevo evento" })).toBeInTheDocument();
  });
});
