import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import EventPage from "./page";

const replace = vi.fn();
const router = { replace }; // stable reference, like Next's real router
const apiFetch = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ id: "e1" }),
}));
vi.mock("../../../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const SYNCED = {
  id: "e1",
  title: "Entrega",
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

describe("EventPage deletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("deletes the event and goes back to the agenda", async () => {
    apiFetch.mockImplementation((path: string, init?: RequestInit) => {
      if (path === "/api/events/e1" && init?.method === "DELETE") return Promise.resolve(undefined);
      if (path === "/api/events/e1") return Promise.resolve(SYNCED);
      return Promise.reject(new Error(`unexpected ${path}`));
    });
    const user = userEvent.setup();
    render(<EventPage />);

    await user.click(await screen.findByRole("button", { name: "Eliminar evento" }));
    expect(screen.getByText(/Se eliminará también de tu Google Calendar\./)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sí, eliminar" }));

    expect(apiFetch).toHaveBeenCalledWith("/api/events/e1", expect.objectContaining({ method: "DELETE" }));
    expect(replace).toHaveBeenCalledWith("/planning");
  });
});
