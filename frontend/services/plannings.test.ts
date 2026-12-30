import { describe, expect, it, vi } from "vitest";

// The API client throws at import time without its env var.
vi.mock("./api", () => ({ apiFetch: vi.fn() }));

import { ApiError } from "./apiError";
import {
  hasPlanningFrom,
  minutesToTime,
  planningErrorMessage,
  suggestedDraft,
  toPlanningDraft,
  toPlanningInput,
} from "./plannings";

describe("toPlanningInput", () => {
  it("sends a timed block as UTC instants of the local times", () => {
    expect(toPlanningInput({ date: "2026-12-10", startTime: "10:00", endTime: "11:30" })).toEqual({
      isAllDay: false,
      startsAt: new Date(2026, 11, 10, 10).toISOString(),
      endsAt: new Date(2026, 11, 10, 11, 30).toISOString(),
    });
  });

  it("sends a block without times as a whole day, from 00:00 UTC to the next day", () => {
    expect(toPlanningInput({ date: "2026-12-31", startTime: "", endTime: "" })).toEqual({
      isAllDay: true,
      startsAt: "2026-12-31T00:00:00Z",
      endsAt: "2027-01-01T00:00:00Z",
    });
  });
});

describe("toPlanningDraft", () => {
  it("reads a timed block in local time and an all-day block by its UTC date", () => {
    const timed = toPlanningInput({ date: "2026-12-10", startTime: "09:15", endTime: "10:45" });
    expect(toPlanningDraft(timed)).toEqual({ date: "2026-12-10", startTime: "09:15", endTime: "10:45" });
    expect(
      toPlanningDraft({ isAllDay: true, startsAt: "2026-12-10T00:00:00Z", endsAt: "2026-12-11T00:00:00Z" }),
    ).toEqual({ date: "2026-12-10", startTime: "", endTime: "" });
  });
});

describe("suggestedDraft", () => {
  it("lasts the estimated hours, or one hour without them, and never passes midnight", () => {
    expect(suggestedDraft("2026-12-10", 10 * 60, 2.5)).toEqual({ date: "2026-12-10", startTime: "10:00", endTime: "12:30" });
    expect(suggestedDraft("2026-12-10", 10 * 60, null).endTime).toBe("11:00");
    expect(suggestedDraft("2026-12-10", 23 * 60, 3).endTime).toBe("23:59");
    expect(minutesToTime(-5)).toBe("00:00");
  });
});

describe("hasPlanningFrom", () => {
  const today = new Date(2026, 11, 10);

  it("is true only when a block ends after the start of today", () => {
    expect(hasPlanningFrom([], today)).toBe(false);
    expect(hasPlanningFrom([{ endsAt: new Date(2026, 11, 9, 18).toISOString() }], today)).toBe(false);
    expect(hasPlanningFrom([{ endsAt: today.toISOString() }], today)).toBe(false);
    expect(hasPlanningFrom([{ endsAt: new Date(2026, 11, 10, 9).toISOString() }], today)).toBe(true);
  });
});

describe("planningErrorMessage", () => {
  const fallback = "No pudimos planificar la tarea. Probá de nuevo.";

  it("explains each error code of the API", () => {
    const error = (status: number, errorCode?: string) => new ApiError(status, errorCode ? ({ errorCode } as never) : null);
    expect(planningErrorMessage(error(400, "invalid_slot"), fallback)).toMatch(/posterior al inicio/);
    expect(planningErrorMessage(error(404, "task_not_found"), fallback)).toBe("La tarea ya no existe. Actualizamos tu lista.");
    expect(planningErrorMessage(error(404, "planning_not_found"), fallback)).toMatch(/Ese bloque ya no existe/);
    expect(planningErrorMessage(error(401), fallback)).toMatch(/sesión venció/);
    expect(planningErrorMessage(error(500), fallback)).toBe(fallback);
    expect(planningErrorMessage(new Error("offline"), fallback)).toBe(fallback);
  });
});
