import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SegmentedControl } from "./SegmentedControl";

const OPTIONS = [
  { value: "week", label: "Semana" },
  { value: "month", label: "Mes" },
] as const;

describe("SegmentedControl", () => {
  it("is a named group with the selected option pressed", () => {
    render(<SegmentedControl label="Período" options={[...OPTIONS]} value="week" onChange={() => {}} />);

    expect(screen.getByRole("group", { name: "Período" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Semana" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Mes" })).toHaveAttribute("aria-pressed", "false");
  });

  it("reports the chosen option", async () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="Período" options={[...OPTIONS]} value="week" onChange={onChange} />);

    await userEvent.click(screen.getByRole("button", { name: "Mes" }));

    expect(onChange).toHaveBeenCalledWith("month");
  });

  it("shows a disabled option without letting it be chosen", async () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="Vista"
        options={[
          { value: "calendar", label: "Calendario" },
          { value: "board", label: "Tablero", disabled: true },
        ]}
        value="calendar"
        onChange={onChange}
      />,
    );

    const board = screen.getByRole("button", { name: "Tablero" });
    expect(board).toBeDisabled();
    await userEvent.click(board);
    expect(onChange).not.toHaveBeenCalled();
  });
});
