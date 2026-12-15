import { beforeEach, describe, expect, it, vi } from "vitest";

import { listPlannedTasks, listUnplannedTasks } from "./tasks";

const apiFetch = vi.fn();

vi.mock("./api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

describe("tasks service, planning lists", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
    apiFetch.mockResolvedValue([]);
  });

  it("asks for the planned tasks of a window as UTC instants", async () => {
    const from = new Date(2026, 11, 14); // local Monday midnight
    const to = new Date(2026, 11, 21);

    await listPlannedTasks(from, to);

    const [path, init] = apiFetch.mock.calls[0];
    const query = new URLSearchParams(path.split("?")[1]);
    expect(path.startsWith("/api/tasks?")).toBe(true);
    expect(query.get("from")).toBe(from.toISOString());
    expect(query.get("to")).toBe(to.toISOString());
    expect(query.get("from")).toMatch(/Z$/);
    expect(init).toEqual({ headers: { Authorization: "Bearer jwt" } });
  });

  it("asks for the unplanned tasks", async () => {
    await listUnplannedTasks();

    expect(apiFetch).toHaveBeenCalledWith("/api/tasks?unplanned=true", { headers: { Authorization: "Bearer jwt" } });
  });
});
