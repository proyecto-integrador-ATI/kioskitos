import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../services/apiError";
import { DeleteTaskButton } from "./DeleteTaskButton";

const apiFetch = vi.fn();
const onDeleted = vi.fn();

vi.mock("../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const renderButton = () =>
  render(<DeleteTaskButton projectId="p1" taskId="t1" taskName="Wireframes" onDeleted={onDeleted} />);
const open = () => userEvent.click(screen.getByRole("button", { name: "Eliminar tarea" }));
const confirm = () => userEvent.click(screen.getByRole("button", { name: "Sí, eliminar" }));

describe("DeleteTaskButton", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("asks for confirmation naming the task", async () => {
    renderButton();

    await open();

    expect(screen.getByRole("dialog", { name: "¿Eliminar la tarea «Wireframes»?" })).toBeInTheDocument();
    expect(screen.getByText(/Sus eventos no se eliminan: quedan sin tarea\./)).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("does nothing when the user cancels", async () => {
    renderButton();

    await open();
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("deletes the task and reports it", async () => {
    apiFetch.mockResolvedValueOnce(undefined);
    renderButton();

    await open();
    await confirm();

    expect(apiFetch).toHaveBeenCalledWith(
      "/api/projects/p1/tasks/t1",
      expect.objectContaining({ method: "DELETE", headers: { Authorization: "Bearer jwt" } }),
    );
    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows a loading state and sends a single request while deleting", async () => {
    apiFetch.mockReturnValueOnce(new Promise(() => {}));
    renderButton();

    await open();
    await confirm();

    const deleting = screen.getByRole("button", { name: "Eliminando…" });
    expect(deleting).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    await userEvent.click(deleting);
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it("explains that the task no longer exists and keeps the dialog open", async () => {
    apiFetch.mockRejectedValueOnce(new ApiError(404, { errorCode: "task_not_found" }));
    renderButton();

    await open();
    await confirm();

    expect(await screen.findByRole("alert")).toHaveTextContent("Esta tarea ya no existe.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("shows a generic error when the deletion fails", async () => {
    apiFetch.mockRejectedValueOnce(new ApiError(500, null));
    renderButton();

    await open();
    await confirm();

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos eliminar la tarea.");
    expect(screen.getByRole("button", { name: "Sí, eliminar" })).toBeEnabled();
  });
});
