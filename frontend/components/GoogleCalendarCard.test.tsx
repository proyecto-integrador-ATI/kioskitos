import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../services/apiError";
import { GoogleCalendarCard } from "./GoogleCalendarCard";

const apiFetch = vi.fn();
const googleLoginConfig = vi.fn();

vi.mock("../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));
vi.mock("@react-oauth/google", () => ({
  GoogleOAuthProvider: ({ children }: { children: ReactNode }) => children,
  // Simulates Google returning an authorization code on click.
  useGoogleLogin: (config: { onSuccess: (r: { code: string }) => void }) => {
    googleLoginConfig(config);
    return () => config.onSuccess({ code: "google-code" });
  },
}));

const STATUS = "/api/google-calendar/status";
const CONNECT = "/api/google-calendar/connect";

/** Answers the status GET and the connect POST. */
function mockApi(status: () => Promise<unknown>, connect: () => Promise<unknown> = () => Promise.reject(new Error("no"))) {
  apiFetch.mockImplementation((path: string) => {
    if (path === STATUS) return status();
    if (path === CONNECT) return connect();
    return Promise.reject(new Error(`unexpected ${path}`));
  });
}

describe("GoogleCalendarCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("shows that it is checking the connection while the status loads", () => {
    mockApi(() => new Promise(() => {}));
    render(<GoogleCalendarCard />);

    expect(screen.getByRole("status")).toHaveTextContent("Revisando tu conexión con Google Calendar");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows the connection as connected when it already works", async () => {
    mockApi(() => Promise.resolve({ status: "Connected", calendarId: "cal" }));
    render(<GoogleCalendarCard />);

    expect(await screen.findByRole("heading", { name: "Google Calendar conectado" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir Google Calendar" })).toHaveAttribute(
      "href",
      "https://calendar.google.com",
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith(STATUS, { headers: { Authorization: "Bearer jwt" } });
  });

  it("connects when not connected and shows the calendar id", async () => {
    mockApi(
      () => Promise.resolve({ status: "NotConnected", calendarId: null }),
      () => Promise.resolve({ calendarId: "abc@group.calendar.google.com", connected: true }),
    );
    render(<GoogleCalendarCard />);

    await userEvent.click(await screen.findByRole("button", { name: "Conectar Google Calendar" }));

    expect(apiFetch).toHaveBeenCalledWith(
      CONNECT,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ code: "google-code" }),
        headers: { Authorization: "Bearer jwt" },
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("abc@group.calendar.google.com");
    expect(screen.getByRole("heading", { name: "Google Calendar conectado" })).toBeInTheDocument();
    expect(googleLoginConfig).toHaveBeenCalledWith(
      expect.objectContaining({ flow: "auth-code", include_granted_scopes: false }),
    );
  });

  it("offers to reconnect when the connection stopped working", async () => {
    mockApi(
      () => Promise.resolve({ status: "NeedsReconnect", calendarId: "cal" }),
      () => Promise.resolve({ calendarId: "new-cal", connected: true }),
    );
    render(<GoogleCalendarCard />);

    expect(await screen.findByRole("heading", { name: "Volvé a conectar Google Calendar" })).toBeInTheDocument();
    expect(screen.getByText(/dejó de funcionar/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Volver a conectar" }));

    expect(await screen.findByRole("heading", { name: "Google Calendar conectado" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("new-cal");
  });

  it("shows a friendly message for a backend error code", async () => {
    mockApi(
      () => Promise.resolve({ status: "NotConnected", calendarId: null }),
      () => Promise.reject(new ApiError(400, { errorCode: "missing_calendar_scope" })),
    );
    render(<GoogleCalendarCard />);

    await userEvent.click(await screen.findByRole("button", { name: "Conectar Google Calendar" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No diste el permiso de Google Calendar");
    expect(alert).toHaveTextContent("missing_calendar_scope");
  });

  it("keeps offering to reconnect when Google does not answer while reconnecting", async () => {
    mockApi(
      () => Promise.resolve({ status: "NeedsReconnect", calendarId: "cal" }),
      () => Promise.reject(new ApiError(503, { errorCode: "google_unavailable" })),
    );
    render(<GoogleCalendarCard />);

    await userEvent.click(await screen.findByRole("button", { name: "Volver a conectar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Google Calendar no respondió");
    expect(screen.getByRole("heading", { name: "Volvé a conectar Google Calendar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volver a conectar" })).toBeEnabled();
  });

  it("shows an error with a retry when the status cannot be checked", async () => {
    apiFetch
      .mockRejectedValueOnce(new ApiError(503, { errorCode: "google_unavailable" }))
      .mockResolvedValueOnce({ status: "Connected", calendarId: "cal" });
    render(<GoogleCalendarCard />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Google Calendar no respondió");

    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("heading", { name: "Google Calendar conectado" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
