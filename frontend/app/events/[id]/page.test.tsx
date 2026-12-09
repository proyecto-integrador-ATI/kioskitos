import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setNotice, takeNotice } from "../../../services/notice";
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

const PENDING = {
  id: "e1",
  title: "Entrega",
  description: null,
  startsAt: "2026-12-22T00:00:00Z",
  endsAt: "2026-12-23T00:00:00Z",
  isAllDay: true,
  isDone: false,
  link: { type: "Project", id: "p1", name: "Website" },
  syncStatus: "Pending",
  syncError: "NotConnected",
  googleEventId: null,
  createdAt: "2026-12-07T12:00:00Z",
  updatedAt: "2026-12-07T12:00:00Z",
};

describe("EventPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("kioskitos_token", "jwt");
    takeNotice();
  });

  it("shows a pending event with the reason and retries the sync", async () => {
    setNotice('Creamos el evento "Entrega" en Kioskitos.');
    apiFetch.mockImplementation((path: string, init?: RequestInit) => {
      if (path === "/api/events/e1") return Promise.resolve(PENDING);
      if (path === "/api/events/e1/sync" && init?.method === "POST")
        return Promise.resolve({ ...PENDING, syncStatus: "Synced", syncError: null, googleEventId: "g1" });
      return Promise.reject(new Error(`unexpected ${path}`));
    });
    const user = userEvent.setup();
    render(<EventPage />);

    expect(await screen.findByRole("heading", { name: "Entrega" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent('Creamos el evento "Entrega" en Kioskitos.');
    expect(screen.getByText("Pendiente de sincronizar")).toBeInTheDocument();
    expect(screen.getByText(/no está conectada/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Website" })).toHaveAttribute("href", "/projects/p1");
    expect(screen.getByRole("link", { name: "Conectar Google Calendar" })).toHaveAttribute("href", "/profile");

    await user.click(screen.getByRole("button", { name: "Reintentar sincronización" }));

    expect(await screen.findByText("En Google Calendar")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar sincronización" })).not.toBeInTheDocument();
  });

  it("shows not found for a missing event", async () => {
    const { ApiError } = await import("../../../services/apiError");
    apiFetch.mockRejectedValue(new ApiError(404, null));
    render(<EventPage />);

    expect(await screen.findByText("El evento no existe.")).toBeInTheDocument();
  });
});
