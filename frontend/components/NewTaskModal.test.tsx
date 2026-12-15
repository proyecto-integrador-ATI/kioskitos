import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NewTaskModal } from "./NewTaskModal";

const apiFetch = vi.fn();

vi.mock("../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const postedBody = () => JSON.parse(apiFetch.mock.calls[0][1].body as string);

describe("NewTaskModal", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("creates the task with medium priority unless another one is chosen", async () => {
    const created = { id: "t1", name: "Bocetar logotipo" };
    apiFetch.mockResolvedValue(created);
    const onCreated = vi.fn();
    render(
      <NewTaskModal projects={[{ id: "p1", name: "Identidad visual" }]} stages={[]} onCreated={onCreated} onClose={() => {}} />,
    );

    await userEvent.type(screen.getByLabelText("Nombre"), "Bocetar logotipo");
    const priority = within(screen.getByRole("group", { name: "Prioridad" }));
    expect(priority.getByRole("radio", { name: "Media" })).toBeChecked();
    await userEvent.click(priority.getByRole("radio", { name: "Alta" }));
    await userEvent.click(screen.getByRole("button", { name: "Crear tarea" }));

    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/tasks", expect.objectContaining({ method: "POST" }));
    expect(postedBody()).toMatchObject({ name: "Bocetar logotipo", status: "Planning", priority: "High" });
    expect(onCreated).toHaveBeenCalledWith(created);
  });

  it("keeps the chosen priority when creating fails", async () => {
    apiFetch.mockRejectedValue(new Error("network"));
    render(
      <NewTaskModal projects={[{ id: "p1", name: "Identidad visual" }]} stages={[]} onCreated={() => {}} onClose={() => {}} />,
    );

    await userEvent.type(screen.getByLabelText("Nombre"), "Bocetar logotipo");
    await userEvent.click(screen.getByRole("radio", { name: "Baja" }));
    await userEvent.click(screen.getByRole("button", { name: "Crear tarea" }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Baja" })).toBeChecked();
  });
});
