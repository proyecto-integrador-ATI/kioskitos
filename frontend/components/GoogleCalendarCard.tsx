"use client";

import { GoogleOAuthProvider, useGoogleLogin } from "@react-oauth/google";
import { useState } from "react";
import { apiFetch } from "../services/api";
import { ApiError } from "../services/apiError";
import { getToken } from "../services/auth";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { SESSION_EXPIRED_MESSAGE } from "../services/session";

// Same scope as GoogleCalendarScopes.AppCreated in the backend (least privilege).
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";

type ConnectResponse = { calendarId: string; connected: boolean };

type Status =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "success"; calendarId: string }
  | { kind: "error"; message: string; errorCode?: string };

const ERROR_MESSAGES: Record<string, string> = {
  missing_calendar_scope:
    "No diste el permiso de Google Calendar. Volvé a intentarlo y marcá la casilla del calendario.",
  missing_refresh_token:
    "Google no devolvió el permiso permanente. Quitá Kioskitos de los accesos de tu cuenta de Google y probá de nuevo.",
  invalid_code: "El código de Google venció o no es válido. Probá de nuevo.",
};

function ConnectCalendar() {
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function connect(code: string) {
    setStatus({ kind: "loading" });
    try {
      const result = await apiFetch<ConnectResponse>("/api/google-calendar/connect", {
        method: "POST",
        headers: { Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ code }),
      });
      setStatus({ kind: "success", calendarId: result.calendarId });
    } catch (e) {
      const errorCode = e instanceof ApiError ? e.problem?.errorCode : undefined;
      const message =
        (errorCode && ERROR_MESSAGES[errorCode]) ??
        (e instanceof ApiError && e.status === 401
          ? SESSION_EXPIRED_MESSAGE
          : "No pudimos conectar Google Calendar.");
      setStatus({ kind: "error", message, errorCode });
    }
  }

  // "auth-code" flow in a popup: Google returns a code that the backend exchanges for tokens
  // (redirect_uri "postmessage"), so the refresh token never reaches the browser.
  const login = useGoogleLogin({
    flow: "auth-code",
    scope: CALENDAR_SCOPE,
    // GIS sends include_granted_scopes=true by default. While the app is unverified, Google
    // drops the request parameters after the "unverified app" warning (400 "missing response_type").
    include_granted_scopes: false,
    onSuccess: (r) => connect(r.code),
    onError: (r) => setStatus({ kind: "error", message: "Google rechazó la autorización.", errorCode: r.error }),
    onNonOAuthError: () => setStatus({ kind: "error", message: "Se cerró la ventana de Google antes de terminar." }),
  });

  const connected = status.kind === "success";

  return (
    <section
      aria-labelledby="calendar-title"
      className="flex max-w-[720px] flex-col gap-4 rounded-[10px] border border-line bg-white p-6"
    >
      <div className="flex items-start gap-3">
        <Icon name="calendar" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {/* There is no status endpoint yet, so "Conectado" is only known right after connecting. */}
          <h2 id="calendar-title" className="text-small-strong text-green">
            {connected ? "Google Calendar conectado" : "Conectá Google Calendar"}
          </h2>
          <p className="text-small text-secondary">
            Kioskitos crea el calendario “Kioskitos” en tu Google Calendar para las entregas de tus proyectos.
          </p>
        </div>
      </div>

      {!connected && (
        <Button onClick={() => login()} disabled={status.kind === "loading"} className="w-fit">
          {status.kind === "loading" ? "Conectando…" : "Conectar Google Calendar"}
        </Button>
      )}

      {status.kind === "success" && (
        <div role="status" className="flex flex-col gap-1 rounded-md border border-line bg-selected px-3 py-2 text-small text-green">
          <p className="text-small-strong">¡Listo! Tu calendario “Kioskitos” está conectado.</p>
          <p className="break-all">
            Id del calendario: <code>{status.calendarId}</code>
          </p>
          <a href="https://calendar.google.com" target="_blank" rel="noreferrer" className="w-fit underline">
            Abrir Google Calendar
          </a>
        </div>
      )}

      {status.kind === "error" && (
        <div role="alert" className="flex flex-col gap-1 rounded-md border border-red bg-white px-3 py-2 text-small text-red">
          <p>{status.message}</p>
          {status.errorCode && (
            <p>
              Código: <code>{status.errorCode}</code>
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** Google Calendar connection card of "Mi cuenta". */
export function GoogleCalendarCard() {
  return (
    <GoogleOAuthProvider clientId={process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? ""}>
      <ConnectCalendar />
    </GoogleOAuthProvider>
  );
}
