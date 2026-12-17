const TOKEN_KEY = "kioskitos_token";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export const getToken = () => localStorage.getItem(TOKEN_KEY);

export function saveToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
  notify();
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  notify();
}

/** Subscribes to saveToken/clearToken in this tab, in the shape useSyncExternalStore expects. */
export function subscribeToToken(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True when the JWT is missing, malformed or past its `exp` claim. */
export function isTokenExpired(token: string | null, now = Date.now()): boolean {
  const payload = token?.split(".")[1];
  if (!payload) return true;
  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const { exp } = JSON.parse(atob(base64)) as { exp?: unknown };
    return typeof exp !== "number" || exp * 1000 <= now;
  } catch {
    return true;
  }
}

export const hasValidSession = () => !isTokenExpired(getToken());
