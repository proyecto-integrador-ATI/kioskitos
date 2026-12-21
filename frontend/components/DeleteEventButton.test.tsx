import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../services/apiError";
import { DeleteEventButton } from "./DeleteEventButton";

const apiFetch = vi.fn();
const onDeleted = vi.fn();

vi.mock("../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const renderButton = (inGoogle = true) =>
  render(<DeleteEventButton eventId="e1" eventTitle="Entrega" inGoogle={inGoogle} onDeleted={onDeleted} />);
const open = () => userEvent.click(screen.getByRole("button", { name: "Eliminar evento" }));
const confirm = () => userEvent.click(screen.getByRole("button", { name: "Sí, eliminar" }));

describe("DeleteEventButton", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("asks for confirmation and warns that it is deleted from Google Calendar too", async () => {
    renderButton();

    await open();

    expect(screen.getByRole("dialog", { name: "¿Eliminar el evento «Entrega»?" })).toBeInTheDocument();
    expect(screen.getByText(/Se eliminará también de tu Google Calendar\./)).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("does not mention Google Calendar for a pending event", async () => {
    renderButton(false);

    await open();

    expect(screen.getByText("Esta acción no se puede deshacer.")).toBeInTheDocument();
    expect(screen.queryByText(/Google Calendar/)).not.toBeInTheDocument();
  });

  it("does nothing when the user cancels", async () => {
    renderButton();

    await open();
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("deletes the event and reports it", async () => {
    apiFetch.mockResolvedValueOnce(undefined);
    renderButton();

    await open();
    await confirm();

    expect(apiFetch).toHaveBeenCalledWith(
      "/api/events/e1",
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

  it.each([
    [404, "event_not_found", "Este evento ya no existe."],
    [409, "google_reconnect_required", "Volvé a conectar Google Calendar"],
    [503, "google_unavailable", "Google Calendar no respondió"],
    [409, "event_changed", "El evento cambió mientras lo mirabas."],
  ])("explains a %i %s and keeps the dialog open", async (status, errorCode, message) => {
    apiFetch.mockRejectedValueOnce(new ApiError(status, { errorCode }));
    renderButton();

    await open();
    await confirm();

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sí, eliminar" })).toBeEnabled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("shows a generic error when the deletion fails unexpectedly", async () => {
    apiFetch.mockRejectedValueOnce(new ApiError(500, null));
    renderButton();

    await open();
    await confirm();

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos eliminar el evento.");
  });
});
