import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeJwt } from "../test/jwt";

const redirectToLogin = vi.fn();
vi.mock("./session", () => ({ redirectToLogin: () => redirectToLogin() }));

vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test");
const { apiFetch, ApiError } = await import("./api");

const fetchMock = vi.fn();
const respond = (status: number, body: unknown = null) =>
  fetchMock.mockResolvedValueOnce(new Response(body === null ? null : JSON.stringify(body), { status }));

const authorized = (token: string, init: RequestInit = {}) => ({
  ...init,
  headers: { Authorization: `Bearer ${token}` },
});

const failure = (request: Promise<unknown>) =>
  request.then(
    () => Promise.reject(new Error("Expected the request to fail.")),
    (e: InstanceType<typeof ApiError>) => e,
  );

// Lets a pending promise settle if it was going to.
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("apiFetch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    localStorage.setItem("kioskitos_token", "stored");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the body of a successful response", async () => {
    respond(200, { id: "c1" });

    await expect(apiFetch("/api/clients", authorized(fakeJwt(3600)))).resolves.toEqual({ id: "c1" });
    expect(fetchMock).toHaveBeenCalledWith("http://api.test/api/clients", expect.anything());
  });

  it("sends the user to the login and never settles when a query gets a 401", async () => {
    respond(401);
    const settled = vi.fn();

    apiFetch("/api/clients", authorized(fakeJwt(3600))).then(settled, settled);
    await flush();

    expect(redirectToLogin).toHaveBeenCalledTimes(1);
    expect(settled).not.toHaveBeenCalled();
  });

  it("does not call the API with a token that has already expired", async () => {
    const settled = vi.fn();

    apiFetch("/api/clients", authorized(fakeJwt(-60))).then(settled, settled);
    await flush();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(redirectToLogin).toHaveBeenCalledTimes(1);
    expect(settled).not.toHaveBeenCalled();
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])(
    "lets the form handle a 401 on %s, dropping the token without leaving the page",
    async (method) => {
      respond(401);

      const error = await failure(apiFetch("/api/clients", authorized(fakeJwt(3600), { method })));

      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(401);
      expect(localStorage.getItem("kioskitos_token")).toBeNull();
      expect(redirectToLogin).not.toHaveBeenCalled();
    },
  );

  it("fails a submit with an expired token before calling the API", async () => {
    const error = await failure(apiFetch("/api/clients", authorized(fakeJwt(-60), { method: "POST" })));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(401);
    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it("treats a 401 without a token (the Google sign-in) as a plain error", async () => {
    respond(401, { title: "Unauthorized" });

    const error = await failure(apiFetch("/api/auth/google", { method: "POST" }));

    expect(error).toBeInstanceOf(ApiError);
    expect(localStorage.getItem("kioskitos_token")).toBe("stored");
    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it("keeps other errors as ApiError with the problem details", async () => {
    respond(404, { errorCode: "client_not_found" });

    const error = await failure(apiFetch("/api/clients/c1", authorized(fakeJwt(3600))));

    expect(error).toBeInstanceOf(ApiError);
    expect(error.problem).toEqual({ errorCode: "client_not_found" });
    expect(redirectToLogin).not.toHaveBeenCalled();
  });
});
