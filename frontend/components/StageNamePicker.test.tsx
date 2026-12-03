import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { StageNamePicker } from "./StageNamePicker";

// The picker only uses constants from services/projects, but importing it loads api.ts,
// which throws without NEXT_PUBLIC_API_URL.
vi.mock("../services/api", () => ({ apiFetch: vi.fn() }));

function Harness({
  available,
  unavailable,
  initial = "",
}: {
  available: string[];
  unavailable?: string[];
  initial?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <StageNamePicker available={available} unavailable={unavailable} value={value} onChange={setValue} />
      <output>{value}</output>
      <button type="button" onClick={() => setValue("")}>
        Reset
      </button>
    </>
  );
}

const combobox = () => screen.getByRole("combobox", { name: "Tipo de etapa" });
const optionNames = () => screen.getAllByRole("option").map((o) => o.textContent);

describe("StageNamePicker", () => {
  it("lists the user's stage types and picks one with a click", async () => {
    render(<Harness available={["Diseño", "Desarrollo", "Testing"]} />);

    await userEvent.click(combobox());
    expect(optionNames()).toEqual(["Diseño", "Desarrollo", "Testing"]);

    await userEvent.click(screen.getByRole("option", { name: "Desarrollo" }));

    expect(screen.getByRole("status")).toHaveTextContent("Desarrollo");
    expect(combobox()).toHaveValue("Desarrollo");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("filters the types ignoring case", async () => {
    render(<Harness available={["Diseño", "Desarrollo", "Testing"]} />);

    await userEvent.type(combobox(), "DES");

    expect(optionNames()).toEqual(["Desarrollo", "Crear «DES»"]);
  });

  it("offers to create a new type and picks it", async () => {
    render(<Harness available={["Diseño"]} />);

    await userEvent.type(combobox(), "  Investigación  ");
    await userEvent.click(screen.getByRole("option", { name: "Crear «Investigación»" }));

    expect(screen.getByRole("status")).toHaveTextContent("Investigación");
    expect(screen.getByText("Se va a crear el tipo «Investigación».")).toBeInTheDocument();
  });

  it("does not offer to create a type that already exists in another case", async () => {
    render(<Harness available={["Diseño"]} />);

    await userEvent.type(combobox(), "diseño");

    expect(optionNames()).toEqual(["Diseño"]);
  });

  it("navigates the options with the arrows and picks with Enter", async () => {
    render(<Harness available={["Diseño", "Desarrollo"]} />);

    await userEvent.click(combobox());
    await userEvent.keyboard("{ArrowDown}{Enter}");

    expect(screen.getByRole("status")).toHaveTextContent("Desarrollo");
  });

  it("closes the list with Escape without picking", async () => {
    render(<Harness available={["Diseño"]} />);

    await userEvent.click(combobox());
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("shows the types already in the project disabled and does not pick them", async () => {
    render(<Harness available={["Diseño", "Desarrollo"]} unavailable={["diseño"]} />);

    await userEvent.click(combobox());
    const design = screen.getByRole("option", { name: "Diseño (ya está en el proyecto)" });
    expect(design).toHaveAttribute("aria-disabled", "true");

    await userEvent.click(design);

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("does not offer to create a type the project already has, even if it is not saved yet", async () => {
    render(<Harness available={[]} unavailable={["Diseño"]} />);

    await userEvent.type(combobox(), "diseño");

    expect(screen.getByRole("option", { name: "Diseño (ya está en el proyecto)" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.queryByRole("option", { name: /Crear/ })).not.toBeInTheDocument();
  });

  it("clears the pick when the user edits the text", async () => {
    render(<Harness available={["Diseño"]} initial="Diseño" />);

    await userEvent.type(combobox(), "{Backspace}");

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(combobox()).toHaveValue("Diseñ");
  });

  it("picks an existing type typed exactly when leaving the field", async () => {
    render(<Harness available={["Diseño"]} />);

    await userEvent.type(combobox(), "diseño");
    await userEvent.tab();

    expect(screen.getByRole("status")).toHaveTextContent("Diseño");
    expect(combobox()).toHaveValue("Diseño");
  });

  it("empties the field when the parent resets the value", async () => {
    render(<Harness available={["Diseño"]} initial="Diseño" />);

    await userEvent.click(screen.getByRole("button", { name: "Reset" }));

    expect(combobox()).toHaveValue("");
  });
});
