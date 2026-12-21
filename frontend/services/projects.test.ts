import { beforeEach, describe, expect, it, vi } from "vitest";

import { addStage, changeProjectStatus, stageDetails } from "./projects";

const apiFetch = vi.fn();

vi.mock("./api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

describe("projects service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("adds a stage to the project with POST and the bearer token", async () => {
    const stage = {
      id: "s1",
      name: "Diseño",
      position: 0,
      description: "Wireframes",
      status: "InProgress",
      estimatedHours: 12.5,
      dueDate: "2027-03-01",
      hasDeliverable: true,
    };
    apiFetch.mockResolvedValueOnce(stage);
    const input = {
      stageName: "Diseño",
      description: "Wireframes",
      status: "InProgress" as const,
      estimatedHours: 12.5,
      dueDate: "2027-03-01",
      hasDeliverable: true,
    };

    const result = await addStage("p1", input);

    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/stages", {
      method: "POST",
      headers: { Authorization: "Bearer jwt" },
      body: JSON.stringify(input),
    });
    expect(result).toEqual(stage);
  });

  it("changes only the project status with PATCH", async () => {
    apiFetch.mockResolvedValueOnce({ id: "p1", status: "Finished", version: 3 });

    const result = await changeProjectStatus("p1", "Finished");

    expect(apiFetch).toHaveBeenCalledWith("/api/projects/p1/status", {
      method: "PATCH",
      headers: { Authorization: "Bearer jwt" },
      body: JSON.stringify({ status: "Finished" }),
    });
    expect(result).toMatchObject({ status: "Finished", version: 3 });
  });

  it("lists the task count of a saved stage first, in singular or plural", () => {
    expect(stageDetails({ taskCount: 0, hasDeliverable: false })).toEqual(["0 tareas"]);
    expect(stageDetails({ taskCount: 1, hasDeliverable: false })).toEqual(["1 tarea"]);
    expect(stageDetails({ taskCount: 3, estimatedHours: 12.5, hasDeliverable: true })).toEqual([
      "3 tareas",
      "12,5 h estimadas",
      "Con entregable",
    ]);
  });

  it("leaves the task count out for stage drafts", () => {
    expect(stageDetails({ estimatedHours: 8, hasDeliverable: false })).toEqual(["8 h estimadas"]);
  });
});
