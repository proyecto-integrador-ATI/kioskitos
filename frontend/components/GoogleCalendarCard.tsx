"use client";

import { GoogleOAuthProvider, useGoogleLogin } from "@react-oauth/google";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../services/apiError";
import {
  connectGoogleCalendar,
  getGoogleCalendarStatus,
  type GoogleCalendarStatus,
} from "../services/googleCalendar";
import { Button } from "./Button";
import { LoadError, Loading } from "./Feedback";
import { Icon } from "./Icon";
import { SESSION_EXPIRED_MESSAGE } from "../services/session";

// Same scope as GoogleCalendarScopes.AppCreated in the backend (least privilege).
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";

type Connection =
  | { kind: "loading" }
  | { kind: "loadError"; message: string }
  | { kind: "ready"; status: GoogleCalendarStatus };

type ConnectAttempt =
  | { kind: "idle" }
  | { kind: "connecting" }
  | { kind: "success"; calendarId: string }
  | { kind: "error"; message: string; errorCode?: string };

const ERROR_MESSAGES: Record<string, string> = {
  missing_calendar_scope:
    "No diste el permiso de Google Calendar. Volvé a intentarlo y marcá la casilla del calendario.",
  missing_refresh_token:
    "Google no devolvió el permiso permanente. Quitá Kioskitos de los accesos de tu cuenta de Google y probá de nuevo.",
  invalid_code: "El código de Google venció o no es válido. Probá de nuevo.",
  google_unavailable: "Google Calendar no respondió y no pudimos revisar tu conexión. Probá de nuevo en un rato.",
};

const HEADINGS: Record<GoogleCalendarStatus, string> = {
  NotConnected: "Conectá Google Calendar",
  Connected: "Google Calendar conectado",
  NeedsReconnect: "Volvé a conectar Google Calendar",
};

function statusErrorMessage(e: unknown) {
  if (e instanceof ApiError && e.status === 401) return "Tu sesión venció. Volvé a iniciar sesión.";
  if (e instanceof ApiError && e.status === 503) return "Google Calendar no respondió. Probá de nuevo en un rato.";
  return "No pudimos revisar tu conexión con Google Calendar.";
}

function ConnectCalendar() {
  const [connection, setConnection] = useState<Connection>({ kind: "loading" });
  const [attempt, setAttempt] = useState<ConnectAttempt>({ kind: "idle" });

  const fetchStatus = useCallback(
    () =>
      getGoogleCalendarStatus()
        .then((r) => setConnection({ kind: "ready", status: r.status }))
        .catch((e) => setConnection({ kind: "loadError", message: statusErrorMessage(e) })),
    [],
  );

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  function retryStatus() {
    setConnection({ kind: "loading" });
    fetchStatus();
  }

  async function connect(code: string) {
    setAttempt({ kind: "connecting" });
    try {
      const result = await connectGoogleCalendar(code);
      setAttempt({ kind: "success", calendarId: result.calendarId });
      setConnection({ kind: "ready", status: "Connected" });
    } catch (e) {
      const errorCode = e instanceof ApiError ? e.problem?.errorCode : undefined;
      const message =
        (errorCode && ERROR_MESSAGES[errorCode]) ??
        (e instanceof ApiError && e.status === 401
          ? SESSION_EXPIRED_MESSAGE
          : "No pudimos conectar Google Calendar.");
      setAttempt({ kind: "error", message, errorCode });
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
    onError: (r) => setAttempt({ kind: "error", message: "Google rechazó la autorización.", errorCode: r.error }),
    onNonOAuthError: () => setAttempt({ kind: "error", message: "Se cerró la ventana de Google antes de terminar." }),
  });

  const status = connection.kind === "ready" ? connection.status : null;
  const connecting = attempt.kind === "connecting";

  return (
    <section
      aria-labelledby="calendar-title"
      aria-busy={connection.kind === "loading"}
      className="flex max-w-[720px] flex-col gap-4 rounded-[10px] border border-line bg-white p-6"
    >
      <div className="flex items-start gap-3">
        <Icon name="calendar" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="calendar-title" className="text-small-strong text-green">
            {status ? HEADINGS[status] : "Google Calendar"}
          </h2>
          {status === "NeedsReconnect" ? (
            <p className="text-small text-secondary">
              Tu conexión dejó de funcionar: Google venció o quitó el permiso, o se borró el calendario “Kioskitos”.
              Hasta que la vuelvas a conectar, los eventos nuevos quedan pendientes de sincronizar.
            </p>
          ) : (
            <p className="text-small text-secondary">
              Kioskitos crea el calendario “Kioskitos” en tu Google Calendar para las entregas de tus proyectos.
            </p>
          )}
        </div>
      </div>

      {connection.kind === "loading" && <Loading>Revisando tu conexión con Google Calendar…</Loading>}

      {connection.kind === "loadError" && <LoadError message={connection.message} onRetry={retryStatus} />}

      {(status === "NotConnected" || status === "NeedsReconnect") && (
        <Button onClick={() => login()} disabled={connecting} className="w-fit">
          {connecting ? "Conectando…" : status === "NeedsReconnect" ? "Volver a conectar" : "Conectar Google Calendar"}
        </Button>
      )}

      {status === "Connected" && attempt.kind !== "success" && (
        <a href="https://calendar.google.com" target="_blank" rel="noreferrer" className="w-fit text-small text-green underline">
          Abrir Google Calendar
        </a>
      )}

      {attempt.kind === "success" && (
        <div role="status" className="flex flex-col gap-1 rounded-md border border-line bg-selected px-3 py-2 text-small text-green">
          <p className="text-small-strong">¡Listo! Tu calendario “Kioskitos” está conectado.</p>
          <p className="break-all">
            Id del calendario: <code>{attempt.calendarId}</code>
          </p>
          <a href="https://calendar.google.com" target="_blank" rel="noreferrer" className="w-fit underline">
            Abrir Google Calendar
          </a>
        </div>
      )}

      {attempt.kind === "error" && (
        <div role="alert" className="flex flex-col gap-1 rounded-md border border-red bg-white px-3 py-2 text-small text-red">
          <p>{attempt.message}</p>
          {attempt.errorCode && (
            <p>
              Código: <code>{attempt.errorCode}</code>
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** Google Calendar connection card of "Mi cuenta": shows the real status of the connection. */
export function GoogleCalendarCard() {
  return (
    <GoogleOAuthProvider clientId={process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? ""}>
      <ConnectCalendar />
    </GoogleOAuthProvider>
  );
}
