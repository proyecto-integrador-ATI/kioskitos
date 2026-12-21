import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { saveToken } from "../services/auth";
import { SESSION_EXPIRED_MESSAGE } from "../services/session";
import { fakeJwt } from "../test/jwt";
import { Alert } from "./Feedback";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

describe("Alert with the expired-session message", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.history.replaceState(null, "", "/clients/c1/edit");
  });

  it("offers to sign in again and comes back to the current page", async () => {
    render(<Alert>{SESSION_EXPIRED_MESSAGE}</Alert>);

    expect(screen.getByRole("alert")).toHaveTextContent(SESSION_EXPIRED_MESSAGE);
    await userEvent.click(screen.getByRole("button", { name: "Ingresar de nuevo" }));

    expect(push).toHaveBeenCalledWith("/login?expired=1&next=%2Fclients%2Fc1%2Fedit");
  });

  it("goes away once the user has signed in again", () => {
    render(<Alert>{SESSION_EXPIRED_MESSAGE}</Alert>);

    act(() => saveToken(fakeJwt(3600)));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps other errors as a plain message", () => {
    render(<Alert>No pudimos guardar los cambios.</Alert>);

    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos guardar los cambios.");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
