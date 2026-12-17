
const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL;

if (!configuredApiUrl) {
  throw new Error("The NEXT_PUBLIC_API_URL variable is not configured.");
}

const API_URL = configuredApiUrl;

import { ApiError, type ProblemDetails } from "./apiError";
import { clearToken, isTokenExpired } from "./auth";
import { redirectToLogin } from "./session";

export { ApiError, type ProblemDetails };

/**
 * A query (GET) sends the user to the login and never settles, so the page does not flash an error.
 * A submit keeps the user on the page and throws a 401, so the form can offer to sign in again without losing what was typed.
 */
function sessionExpired(isQuery: boolean, problem: ProblemDetails | null = null): Promise<never> {
  if (isQuery) {
    redirectToLogin();
    return new Promise<never>(() => {});
  }
  clearToken();
  throw new ApiError(401, problem);
}

export async function apiFetch<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const authorization = new Headers(options?.headers).get("Authorization");
  const isQuery = (options?.method ?? "GET").toUpperCase() === "GET";

  if (authorization && isTokenExpired(authorization.replace(/^Bearer\s+/i, ""))) {
    return sessionExpired(isQuery);
  }

  const response = await fetch(
    `${API_URL.replace(/\/$/, "")}/${path.replace(/^\//, "")}`,
    {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options?.headers,
      },
    },
  );

  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as ProblemDetails | null;
    if (response.status === 401 && authorization) return sessionExpired(isQuery, problem);
    throw new ApiError(response.status, problem);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
