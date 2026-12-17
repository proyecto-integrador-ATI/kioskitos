import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../services/apiError";
import { takeNotice } from "../services/notice";
import { DeleteStageButton } from "./DeleteStageButton";

const replace = vi.fn();
const router = { replace };
const apiFetch = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const STAGE = { id: "s2", name: "Desarrollo", taskCount: 3 };

const open = () => userEvent.click(screen.getByRole("button", { name: "Eliminar etapa" }));
const confirm = () => userEvent.click(screen.getByRole("button", { name: "Sí, eliminar" }));

describe("DeleteStageButton", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    takeNotice();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("asks for confirmation naming the stage and how many tasks go with it", async () => {
    render(<DeleteStageButton projectId="p1" stage={STAGE} />);

    await open();

    const dialog = within(screen.getByRole("dialog", { name: "¿Eliminar la etapa «Desarrollo»?" }));
    expect(dialog.getByText("Se eliminarán también sus 3 tareas. Esta acción no se puede deshacer.")).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it.each([
    [0, "La etapa no tiene tareas. Esta acción no se puede deshacer."],
    [1, "Se eliminará también su tarea. Esta acción no se puede deshacer."],
  ])("words the confirmation for %i tasks", async (taskCount, text) => {
    render(<DeleteStageButton projectId="p1" stage={{ ...STAGE, taskCount }} />);

    await open();

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("does nothing when the user cancels", async () => {
    render(<DeleteStageButton projectId="p1" stage={STAGE} />);

    await open();
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("deletes the stage, leaves a notice and goes back to the project", async () => {
    apiFetch.mockResolvedValueOnce(undefined);
    render(<DeleteStageButton projectId="p1" stage={STAGE} />);

    await open();
    await confirm();

    expect(apiFetch).toHaveBeenCalledWith(
      "/api/projects/p1/stages/s2",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(replace).toHaveBeenCalledWith("/projects/p1");
    expect(takeNotice()).toBe("Eliminamos la etapa «Desarrollo».");
  });

  it("shows a loading state and sends a single request while deleting", async () => {
    apiFetch.mockReturnValueOnce(new Promise(() => {}));
    render(<DeleteStageButton projectId="p1" stage={STAGE} />);

    await open();
    await confirm();

    const busy = screen.getByRole("button", { name: "Eliminando…" });
    expect(busy).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    [new ApiError(404, { status: 404, errorCode: "stage_not_found" }), "Esta etapa ya no existe."],
    [new ApiError(404, { status: 404, errorCode: "project_not_found" }), "El proyecto ya no existe."],
    [new ApiError(409, { status: 409, errorCode: "generic_stage" }), "Esta etapa no se puede eliminar."],
    [new ApiError(401, { status: 401 }), "Tu sesión venció. Ingresá de nuevo para seguir."],
    [new ApiError(500, { status: 500 }), "No pudimos eliminar la etapa. Probá de nuevo."],
    [new TypeError("Failed to fetch"), "No pudimos eliminar la etapa. Probá de nuevo."],
  ])("keeps the dialog open with a message when the delete fails (%#)", async (error, message) => {
    apiFetch.mockRejectedValueOnce(error);
    render(<DeleteStageButton projectId="p1" stage={STAGE} />);

    await open();
    await confirm();

    const dialog = within(screen.getByRole("dialog"));
    expect(await dialog.findByRole("alert")).toHaveTextContent(message);
    expect(replace).not.toHaveBeenCalled();
    expect(takeNotice()).toBeNull();
  });
});
