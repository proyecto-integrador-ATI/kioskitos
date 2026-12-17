import { clearToken } from "./auth";

export const SESSION_EXPIRED_MESSAGE = "Tu sesión venció. Ingresá de nuevo para seguir.";

/** Returns `next` only when it is a path inside the app, so the login cannot redirect to another site. */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  return next;
}

export const currentPath = () => `${window.location.pathname}${window.location.search}`;

export function expiredLoginUrl(next = currentPath()) {
  const params = new URLSearchParams({ expired: "1" });
  const safeNext = safeNextPath(next);
  if (safeNext && safeNext !== "/login") params.set("next", safeNext);
  return `/login?${params}`;
}

/** Drops the stored token and reloads into the login, which shows the expired-session notice. */
export function redirectToLogin() {
  clearToken();
  window.location.replace(expiredLoginUrl());
}
