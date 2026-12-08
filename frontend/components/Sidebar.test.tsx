import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Sidebar } from "./Sidebar";

describe("Sidebar", () => {
  it("links to every section", () => {
    render(<Sidebar />);

    const nav = within(screen.getByRole("navigation", { name: "Navegación principal" }));
    expect(nav.getByRole("link", { name: "Hoy" })).toHaveAttribute("href", "/home");
    expect(nav.getByRole("link", { name: "Planificación" })).toHaveAttribute("href", "/planning");
    expect(nav.getByRole("link", { name: "Proyectos" })).toHaveAttribute("href", "/projects");
    expect(nav.getByRole("link", { name: "Clientes" })).toHaveAttribute("href", "/clients");
    expect(nav.getByRole("link", { name: "Mi cuenta" })).toHaveAttribute("href", "/profile");
    expect(nav.getByRole("link", { name: "Kioskitos, ir a Hoy" })).toHaveAttribute("href", "/home");
  });

  it("marks only the active section as the current page", () => {
    render(<Sidebar active="Clientes" />);

    expect(screen.getByRole("link", { name: "Clientes" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Hoy" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Mi cuenta" })).not.toHaveAttribute("aria-current");
  });
});
