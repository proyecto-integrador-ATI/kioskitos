import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EventList } from "./EventList";

const apiFetch = vi.fn();

vi.mock("../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const event = (overrides: Record<string, unknown>) => ({
  id: "e1",
  title: "Kickoff",
  description: null,
  startsAt: "2026-12-22T00:00:00Z",
  endsAt: "2026-12-23T00:00:00Z",
  isAllDay: true,
  isDone: false,
  link: null,
  syncStatus: "Synced",
  syncError: null,
  googleEventId: "g1",
  createdAt: "2026-12-07T12:00:00Z",
  updatedAt: "2026-12-07T12:00:00Z",
  ...overrides,
});

describe("EventList", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("shows the events as cards in the order the API returns them", async () => {
    apiFetch.mockResolvedValue([
      event({ id: "e1", title: "Kickoff", link: { type: "Client", id: "c1", name: "Luna Café", projectId: null } }),
      event({
        id: "e2",
        title: "Revisión",
        description: "Llevar los bocetos",
        startsAt: "2026-12-23T00:00:00Z",
        endsAt: "2026-12-24T00:00:00Z",
        link: { type: "Stage", id: "s1", name: "Website / Diseño", projectId: "p1" },
      }),
      event({ id: "e3", title: "Llamada", startsAt: "2026-12-24T00:00:00Z", endsAt: "2026-12-25T00:00:00Z" }),
    ]);

    render(<EventList emptyTitle="Sin eventos" />);

    const cards = await screen.findAllByRole("article");
    expect(cards.map((card) => card.getAttribute("aria-label"))).toEqual(["Kickoff", "Revisión", "Llamada"]);

    const kickoff = within(cards[0]);
    expect(kickoff.getByRole("link", { name: "Kickoff" })).toHaveAttribute("href", "/events/e1");
    expect(kickoff.getByText("Martes 22 dic 2026 · Todo el día")).toBeInTheDocument();
    expect(kickoff.getByRole("link", { name: "Luna Café" })).toHaveAttribute("href", "/clients/c1");
    expect(kickoff.getByText("En Google Calendar")).toBeInTheDocument();

    const review = within(cards[1]);
    expect(review.getByText("Llevar los bocetos")).toBeInTheDocument();
    expect(review.getByRole("link", { name: "Website / Diseño" })).toHaveAttribute("href", "/projects/p1/stages/s1");
    expect(within(cards[2]).getByText("Sin vínculo")).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith("/api/events", { headers: { Authorization: "Bearer jwt" } });
  });

  it("marks pending and done events", async () => {
    apiFetch.mockResolvedValue([event({ syncStatus: "Pending", syncError: "NotConnected", isDone: true })]);

    render(<EventList emptyTitle="Sin eventos" />);

    const card = await screen.findByRole("article", { name: "Kickoff" });
    expect(card).toHaveClass("border-dashed", "border-red");
    expect(within(card).getByText("Pendiente de sincronizar")).toBeInTheDocument();
    expect(within(card).getByText("Realizado")).toBeInTheDocument();
  });

  it("asks for the events of the link from the start of today", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 10, 15, 30) });
    apiFetch.mockResolvedValue([]);

    render(<EventList range="upcoming" link={{ type: "Project", id: "p1" }} emptyTitle="Sin eventos" />);

    expect(await screen.findByText("Sin eventos")).toBeInTheDocument();
    const from = new Date(2026, 11, 10).toISOString();
    expect(apiFetch).toHaveBeenCalledWith(
      `/api/events?from=${encodeURIComponent(from)}&linkType=Project&linkId=p1`,
      expect.anything(),
    );
    vi.useRealTimers();
  });

  it("shows an error and retries", async () => {
    apiFetch.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce([event({})]);

    render(<EventList emptyTitle="Sin eventos" />);

    expect(await screen.findByText("No pudimos cargar los eventos.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("article", { name: "Kickoff" })).toBeInTheDocument();
  });
});
