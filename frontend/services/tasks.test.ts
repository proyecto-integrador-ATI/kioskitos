import { beforeEach, describe, expect, it, vi } from "vitest";

import { listPendingTasks, listPlannedTasks, listUnplannedTasks } from "./tasks";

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

  it("asks for the tasks to plan from the start of the local day", async () => {
    const since = new Date(2026, 11, 10); // local midnight

    await listUnplannedTasks(since);

    const [path, init] = apiFetch.mock.calls[0];
    const query = new URLSearchParams(path.split("?")[1]);
    expect(query.get("unplanned")).toBe("true");
    expect(query.get("since")).toBe(since.toISOString());
    expect(init).toEqual({ headers: { Authorization: "Bearer jwt" } });
  });

  it("asks for every pending task", async () => {
    await listPendingTasks();

    expect(apiFetch).toHaveBeenCalledWith("/api/tasks?pending=true", { headers: { Authorization: "Bearer jwt" } });
  });
});
