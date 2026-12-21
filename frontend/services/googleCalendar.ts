import { apiFetch } from "./api";
import { getToken } from "./auth";

export type GoogleCalendarStatus = "NotConnected" | "Connected" | "NeedsReconnect";

export type GoogleCalendarStatusResponse = { status: GoogleCalendarStatus; calendarId: string | null };

export type ConnectGoogleCalendarResponse = { calendarId: string; connected: boolean };

const authHeaders = () => ({ Authorization: `Bearer ${getToken()}` });

/** Tests the stored connection against Google, so it can take a moment. */
export const getGoogleCalendarStatus = () =>
  apiFetch<GoogleCalendarStatusResponse>("/api/google-calendar/status", { headers: authHeaders() });

export const connectGoogleCalendar = (code: string) =>
  apiFetch<ConnectGoogleCalendarResponse>("/api/google-calendar/connect", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ code }),
  });
