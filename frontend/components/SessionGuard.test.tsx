import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeJwt } from "../test/jwt";
import { SessionGuard } from "./SessionGuard";

let pathname = "/planning";
const redirectToLogin = vi.fn();

vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("../services/session", () => ({ redirectToLogin: () => redirectToLogin() }));

describe("SessionGuard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    pathname = "/planning";
  });

  it("sends the user to the login when the saved token has expired", () => {
    localStorage.setItem("kioskitos_token", fakeJwt(-60));
    render(<SessionGuard />);

    expect(redirectToLogin).toHaveBeenCalledTimes(1);
  });

  it("checks again on every navigation", () => {
    localStorage.setItem("kioskitos_token", fakeJwt(3600));
    const { rerender } = render(<SessionGuard />);
    expect(redirectToLogin).not.toHaveBeenCalled();

    localStorage.setItem("kioskitos_token", fakeJwt(-60));
    pathname = "/clients";
    rerender(<SessionGuard />);

    expect(redirectToLogin).toHaveBeenCalledTimes(1);
  });

  it("leaves a valid session alone", () => {
    localStorage.setItem("kioskitos_token", fakeJwt(3600));
    render(<SessionGuard />);

    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it("leaves signed-out users to each page's own check", () => {
    render(<SessionGuard />);

    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it("does nothing on the login itself", () => {
    pathname = "/login";
    localStorage.setItem("kioskitos_token", fakeJwt(-60));
    render(<SessionGuard />);

    expect(redirectToLogin).not.toHaveBeenCalled();
  });
});
