import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import CalendarPage from "./page";

const ME = { userId: "1", email: "ana@example.com", name: "Ana" };
const replace = vi.fn();
const router = { replace }; // stable reference, like Next's real router
const apiFetch = vi.fn();
const googleLoginConfig = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("../../services/api", () => ({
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

describe("CalendarPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("redirects to login when there is no session", () => {
    render(<CalendarPage />);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("shows the Google Calendar card once the session is checked", async () => {
    localStorage.setItem("kioskitos_token", "jwt");
    apiFetch.mockImplementation((path: string) =>
      path === "/api/auth/me"
        ? Promise.resolve(ME)
        : Promise.resolve({ status: "NotConnected", calendarId: null }),
    );
    render(<CalendarPage />);

    expect(await screen.findByRole("button", { name: "Conectar Google Calendar" })).toBeInTheDocument();
    expect(screen.getByText("Sesión iniciada como ana@example.com")).toBeInTheDocument();
  });
});
