import { beforeEach, describe, expect, it, vi } from "vitest";

import { addStage } from "./projects";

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
});
