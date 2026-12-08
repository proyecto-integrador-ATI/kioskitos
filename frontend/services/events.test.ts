import { describe, expect, it, vi } from "vitest";

vi.mock("./api", () => ({ apiFetch: vi.fn() }));

import { ApiError } from "./apiError";
import { createEventErrorMessage, formatEventDates, toEventDates } from "./events";

describe("toEventDates", () => {
  it("sends all-day events as UTC midnights with an exclusive end", () => {
    expect(
      toEventDates({ isAllDay: true, startDate: "2026-12-30", startTime: "", endDate: "2026-12-31", endTime: "" }),
    ).toEqual({ isAllDay: true, startsAt: "2026-12-30T00:00:00Z", endsAt: "2027-01-01T00:00:00Z" });
  });

  it("reads timed events in local time and sends them as UTC", () => {
    const result = toEventDates({
      isAllDay: false,
      startDate: "2026-12-22",
      startTime: "10:00",
      endDate: "2026-12-22",
      endTime: "11:30",
    });

    expect(result.isAllDay).toBe(false);
    expect(result.startsAt).toBe(new Date(2026, 11, 22, 10, 0).toISOString());
    expect(result.endsAt).toBe(new Date(2026, 11, 22, 11, 30).toISOString());
  });
});

describe("formatEventDates", () => {
  it("shows a one-day all-day event without shifting the day", () => {
    expect(
      formatEventDates({ isAllDay: true, startsAt: "2026-12-22T00:00:00Z", endsAt: "2026-12-23T00:00:00Z" }),
    ).toBe("Martes 22 dic 2026 · Todo el día");
  });

  it("shows a timed event in local time", () => {
    const startsAt = new Date(2026, 11, 22, 10, 0).toISOString();
    const endsAt = new Date(2026, 11, 22, 11, 30).toISOString();

    expect(formatEventDates({ isAllDay: false, startsAt, endsAt })).toBe("Martes 22 dic 2026, 10:00 – 11:30");
  });
});

describe("createEventErrorMessage", () => {
  it("maps the backend error codes", () => {
    expect(createEventErrorMessage(new ApiError(404, { errorCode: "link_not_found" }))).toMatch(/vincular/);
    expect(createEventErrorMessage(new ApiError(400, { errorCode: "invalid_dates" }))).toMatch(/después de empezar/);
    expect(createEventErrorMessage(new Error("network"))).toBe("No pudimos crear el evento. Probá de nuevo.");
  });
});
