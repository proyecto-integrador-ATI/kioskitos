import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PriorityIndicator } from "./PriorityIndicator";
import { PriorityPicker } from "./PriorityPicker";

// The labels live in services/tasks, which imports the API client: api.ts throws without its env var.
vi.mock("../services/api", () => ({ apiFetch: vi.fn() }));

describe("PriorityPicker", () => {
  it("is a radio group with the current priority checked", () => {
    render(<PriorityPicker value="Medium" onChange={() => {}} />);

    expect(screen.getByRole("group", { name: "Prioridad" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("value"))).toEqual(["Low", "Medium", "High"]);
    expect(screen.getByRole("radio", { name: "Media" })).toBeChecked();
  });

  it("reports the chosen priority", async () => {
    const onChange = vi.fn();
    render(<PriorityPicker value="Medium" onChange={onChange} />);

    await userEvent.click(screen.getByRole("radio", { name: "Alta" }));

    expect(onChange).toHaveBeenCalledWith("High");
  });

  it("can be disabled", () => {
    render(<PriorityPicker value="Low" onChange={() => {}} disabled />);

    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
  });
});

describe("PriorityIndicator", () => {
  it("shows the full label by default", () => {
    render(<PriorityIndicator priority="Low" />);

    expect(screen.getByText("Prioridad baja")).toBeInTheDocument();
  });

  it("shows only the level when compact, keeping the full meaning for screen readers", () => {
    const { container } = render(<PriorityIndicator priority="High" size="compact" />);

    expect(screen.getByText("Alta")).toBeVisible();
    expect(container).toHaveTextContent("Prioridad Alta");
  });
});
