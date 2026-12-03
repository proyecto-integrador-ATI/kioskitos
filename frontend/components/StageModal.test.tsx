import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { StageModal } from "./StageModal";

const apiFetch = vi.fn();

vi.mock("../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const STAGE_NAMES = [
  { id: "n1", name: "Diseño" },
  { id: "n2", name: "Desarrollo" },
];

const onSave = vi.fn();
const onClose = vi.fn();

function renderModal(props: Partial<Parameters<typeof StageModal>[0]> = {}) {
  render(<StageModal unavailableStageNames={["Diseño"]} onSave={onSave} onClose={onClose} {...props} />);
}

const typeCombobox = () => screen.getByRole("combobox", { name: "Tipo de etapa" });
const submit = (name = "Agregar etapa") => userEvent.click(screen.getByRole("button", { name }));

async function pickType(name: string) {
  await userEvent.click(typeCombobox());
  await userEvent.click(await screen.findByRole("option", { name }));
}

describe("StageModal", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
    apiFetch.mockResolvedValue(STAGE_NAMES);
  });

  it("opens with the stage type focused and the defaults", async () => {
    renderModal();

    expect(screen.getByRole("dialog", { name: "Agregar etapa" })).toBeInTheDocument();
    expect(typeCombobox()).toHaveFocus();
    expect(screen.getByLabelText("Estado")).toHaveValue("Planning");
    expect(screen.getByLabelText("Tiene entregable para el cliente")).not.toBeChecked();
  });

  it("hands every field to onSave without calling the API", async () => {
    renderModal();

    await pickType("Desarrollo");
    await userEvent.type(screen.getByLabelText("Descripción"), "  Front y back  ");
    await userEvent.selectOptions(screen.getByLabelText("Estado"), "InProgress");
    await userEvent.type(screen.getByLabelText("Horas estimadas"), "12,5");
    await userEvent.type(screen.getByLabelText("Fecha de entrega"), "2027-03-01");
    await userEvent.click(screen.getByLabelText("Tiene entregable para el cliente"));
    await submit();

    expect(onSave).toHaveBeenCalledWith({
      stageName: "Desarrollo",
      description: "Front y back",
      status: "InProgress",
      estimatedHours: 12.5,
      dueDate: "2027-03-01",
      hasDeliverable: true,
    });
    // Only the stage types lookup; saving is up to the parent.
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith("/api/stage-names", expect.anything());
  });

  it("leaves the empty optional fields out", async () => {
    renderModal();

    await pickType("Desarrollo");
    await submit();

    expect(onSave).toHaveBeenCalledWith({ stageName: "Desarrollo", status: "Planning", hasDeliverable: false });
  });

  it("hands over a new stage type created from the picker", async () => {
    renderModal();

    await userEvent.type(typeCombobox(), "Investigación");
    await userEvent.click(screen.getByRole("option", { name: "Crear «Investigación»" }));
    await submit();

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ stageName: "Investigación" }));
  });

  it("does not let the user pick an unavailable type", async () => {
    renderModal();

    await userEvent.click(typeCombobox());

    expect(await screen.findByRole("option", { name: "Diseño (ya está en el proyecto)" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("asks for a stage type before saving", async () => {
    renderModal();

    await submit();

    expect(await screen.findByText("Elegí o creá un tipo de etapa.")).toBeInTheDocument();
    expect(typeCombobox()).toHaveAttribute("aria-invalid", "true");
    expect(onSave).not.toHaveBeenCalled();
  });

  it.each(["-1", "abc", "1000000"])("rejects %s as estimated hours", async (hours) => {
    renderModal();

    await pickType("Desarrollo");
    await userEvent.type(screen.getByLabelText("Horas estimadas"), hours);
    await submit();

    expect(
      await screen.findByText("Las horas estimadas deben ser un número entre 0 y 999999,99."),
    ).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("fills the form with the stage being edited", async () => {
    renderModal({
      unavailableStageNames: [],
      stage: {
        stageName: "Desarrollo",
        description: "Front",
        status: "Blocked",
        estimatedHours: 12.5,
        dueDate: "2027-03-01",
        hasDeliverable: true,
      },
    });

    expect(screen.getByRole("dialog", { name: "Editar etapa" })).toBeInTheDocument();
    expect(typeCombobox()).toHaveValue("Desarrollo");
    expect(screen.getByLabelText("Descripción")).toHaveValue("Front");
    expect(screen.getByLabelText("Estado")).toHaveValue("Blocked");
    expect(screen.getByLabelText("Horas estimadas")).toHaveValue("12,5");
    expect(screen.getByLabelText("Fecha de entrega")).toHaveValue("2027-03-01");
    expect(screen.getByLabelText("Tiene entregable para el cliente")).toBeChecked();

    await userEvent.clear(screen.getByLabelText("Descripción"));
    await submit("Guardar cambios");

    expect(onSave).toHaveBeenCalledWith({
      stageName: "Desarrollo",
      status: "Blocked",
      estimatedHours: 12.5,
      dueDate: "2027-03-01",
      hasDeliverable: true,
    });
  });

  it("shows a loading state and saves once while onSave is pending", async () => {
    onSave.mockReturnValue(new Promise(() => {}));
    renderModal();

    await pickType("Desarrollo");
    await submit();

    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Guardando…" }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("shows the message returned by onSave and keeps the data", async () => {
    onSave.mockResolvedValue("El proyecto ya tiene una etapa de ese tipo. Elegí otro.");
    renderModal();

    await pickType("Desarrollo");
    await userEvent.type(screen.getByLabelText("Descripción"), "Front");
    await submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El proyecto ya tiene una etapa de ese tipo. Elegí otro.",
    );
    expect(typeCombobox()).toHaveValue("Desarrollo");
    expect(screen.getByLabelText("Descripción")).toHaveValue("Front");
    expect(screen.getByRole("button", { name: "Agregar etapa" })).toBeEnabled();
  });

  it("shows a generic error when onSave throws", async () => {
    onSave.mockRejectedValue(new Error("boom"));
    renderModal();

    await pickType("Desarrollo");
    await submit();

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos guardar la etapa. Probá de nuevo.");
  });

  it("closes with Cancelar and with Escape", async () => {
    renderModal();

    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByLabelText("Descripción"));
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("closes only the type list with Escape while it is open", async () => {
    renderModal();

    await userEvent.click(typeCombobox());
    await screen.findByRole("listbox");
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("still lets the user create a type when the stage types cannot be loaded", async () => {
    apiFetch.mockRejectedValue(new Error("down"));
    renderModal();

    await userEvent.type(typeCombobox(), "Testing");
    await userEvent.click(screen.getByRole("option", { name: "Crear «Testing»" }));
    await submit();

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ stageName: "Testing" }));
  });
});
