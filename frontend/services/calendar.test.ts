import { describe, expect, it } from "vitest";

import {
  allDayDates,
  bannerLayout,
  blockGeometry,
  clipToDay,
  dayKey,
  formatAllDayDates,
  formatTimeRange,
  HOUR_HEIGHT,
  hourRange,
  isAllDayItem,
  isBannerItem,
  isMultiDaySpan,
  itemsOfDay,
  layoutColumns,
  longDayLabel,
  MIN_BLOCK_HEIGHT,
  minutesAt,
  periodLabel,
  shiftAnchor,
  startOfWeek,
  toCalendarItems,
  visibleRange,
  weekRowLayout,
  type TimeSpan,
} from "./calendar";
import type { CalendarEvent } from "./events";
import type { UserTask } from "./tasks";

// Local dates: these tests hold in any time zone.
const at = (day: number, hour = 0, minute = 0, month = 11, year = 2026) => new Date(year, month, day, hour, minute);
const span = (start: Date, end: Date): TimeSpan => ({ start, end });

describe("startOfWeek", () => {
  it("goes back to Monday, also from a Sunday", () => {
    expect(dayKey(startOfWeek(at(10, 15)))).toBe("2026-12-07"); // Thursday
    expect(dayKey(startOfWeek(at(13)))).toBe("2026-12-07"); // Sunday
    expect(dayKey(startOfWeek(at(7)))).toBe("2026-12-07"); // Monday itself
    expect(startOfWeek(at(10, 15)).getHours()).toBe(0);
  });
});

describe("visibleRange", () => {
  it("shows Monday to Sunday in the week view", () => {
    const range = visibleRange("week", at(10, 15));

    expect(range.days.map(dayKey)).toEqual([
      "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13",
    ]);
    expect(range.start).toEqual(at(7));
    expect(range.end).toEqual(at(14));
  });

  it("shows whole weeks around the month in the month view", () => {
    const range = visibleRange("month", at(10));

    // December 2026 starts on Tuesday 1 and ends on Thursday 31 (Figma "Mes": 30 nov – 3 ene).
    expect(dayKey(range.start)).toBe("2026-11-30");
    expect(dayKey(range.end)).toBe("2027-01-04");
    expect(range.days).toHaveLength(35);
  });

  it("keeps every day at midnight across a daylight saving change", () => {
    // Europe moves its clocks on Sunday 28 March 2027 (run with TZ=Europe/Madrid to exercise it).
    const range = visibleRange("week", at(25, 12, 0, 2, 2027));

    expect(range.days.map(dayKey)).toEqual([
      "2027-03-22", "2027-03-23", "2027-03-24", "2027-03-25", "2027-03-26", "2027-03-27", "2027-03-28",
    ]);
    expect(range.days.every((d) => d.getHours() === 0)).toBe(true);
    expect(dayKey(range.end)).toBe("2027-03-29");
  });

  it("uses six rows when the month needs them", () => {
    // August 2027 starts on Sunday and ends on Tuesday.
    expect(visibleRange("month", at(15, 0, 0, 7, 2027)).days).toHaveLength(42);
  });
});

describe("shiftAnchor", () => {
  it("moves a week or a month, across years", () => {
    expect(dayKey(shiftAnchor("week", at(10), 1))).toBe("2026-12-14");
    expect(dayKey(shiftAnchor("week", at(10), -1))).toBe("2026-11-30");
    expect(dayKey(shiftAnchor("month", at(31), 1))).toBe("2027-01-01");
    expect(dayKey(shiftAnchor("month", at(10, 0, 0, 0, 2027), -1))).toBe("2026-12-01");
  });
});

describe("periodLabel", () => {
  it("names the week inside one month", () => {
    expect(periodLabel("week", at(10))).toBe("7 – 13 de diciembre de 2026");
  });

  it("names a week across two months or two years", () => {
    expect(periodLabel("week", at(2))).toBe("30 de noviembre – 6 de diciembre de 2026");
    expect(periodLabel("week", at(31))).toBe("28 de diciembre de 2026 – 3 de enero de 2027");
  });

  it("names the month with a capital letter", () => {
    expect(periodLabel("month", at(10))).toBe("Diciembre de 2026");
  });
});

describe("clipToDay", () => {
  it("keeps the part of the span inside the day", () => {
    expect(clipToDay(span(at(10, 9), at(10, 11)), at(10))).toEqual(span(at(10, 9), at(10, 11)));
    expect(clipToDay(span(at(9, 22), at(10, 2)), at(10))).toEqual(span(at(10), at(10, 2)));
    expect(clipToDay(span(at(9, 22), at(10, 2)), at(9))).toEqual(span(at(9, 22), at(10)));
  });

  it("returns null when the span only touches the day's edge", () => {
    expect(clipToDay(span(at(9, 22), at(10)), at(10))).toBeNull();
    expect(clipToDay(span(at(11), at(11, 1)), at(10))).toBeNull();
  });
});

describe("hourRange", () => {
  const days = visibleRange("week", at(10)).days;

  it("is 08–19 when everything fits", () => {
    expect(hourRange([span(at(10, 9), at(10, 11))], days)).toEqual({ first: 8, last: 19 });
  });

  it("stretches to whole hours to show early and late items", () => {
    expect(hourRange([span(at(8, 7, 30), at(8, 8, 30)), span(at(11, 19), at(11, 20, 15))], days)).toEqual({
      first: 7,
      last: 21,
    });
  });

  it("ignores items outside the visible days", () => {
    expect(hourRange([span(at(20, 5), at(20, 6))], days)).toEqual({ first: 8, last: 19 });
  });

  it("goes to midnight for an item that crosses it", () => {
    expect(hourRange([span(at(10, 22), at(11, 1))], days)).toEqual({ first: 0, last: 24 });
  });
});

describe("blockGeometry", () => {
  it("places the block by its start and sizes it by its length", () => {
    expect(blockGeometry(span(at(10, 9), at(10, 11)), at(10), 8)).toEqual({ top: HOUR_HEIGHT, height: 2 * HOUR_HEIGHT });
    expect(blockGeometry(span(at(10, 10, 30), at(10, 11)), at(10), 8)).toEqual({
      top: 2.5 * HOUR_HEIGHT,
      height: HOUR_HEIGHT / 2,
    });
  });

  it("keeps very short blocks readable", () => {
    expect(blockGeometry(span(at(10, 9), at(10, 9, 10)), at(10), 8).height).toBe(MIN_BLOCK_HEIGHT);
  });
});

describe("layoutColumns", () => {
  const block = (name: string, start: Date, end: Date) => ({ name, start, end });
  const columnsOf = (items: ReturnType<typeof block>[]) =>
    Object.fromEntries(layoutColumns(items).map((p) => [p.item.name, [p.column, p.columns]]));

  it("gives the whole width to blocks that do not overlap", () => {
    expect(columnsOf([block("a", at(10, 9), at(10, 10)), block("b", at(10, 10), at(10, 11))])).toEqual({
      a: [0, 1],
      b: [0, 1],
    });
  });

  it("puts overlapping blocks side by side and reuses freed columns", () => {
    expect(
      columnsOf([
        block("a", at(10, 9), at(10, 12)),
        block("b", at(10, 10), at(10, 11)),
        block("c", at(10, 11), at(10, 13)), // starts when b ends: takes b's column
        block("d", at(10, 14), at(10, 15)), // a new group, alone
      ]),
    ).toEqual({ a: [0, 2], b: [1, 2], c: [1, 2], d: [0, 1] });
  });

  it("counts every column of a chain of overlaps", () => {
    expect(
      columnsOf([
        block("a", at(10, 9), at(10, 11)),
        block("b", at(10, 9, 30), at(10, 11)),
        block("c", at(10, 10), at(10, 11)),
      ]),
    ).toEqual({ a: [0, 3], b: [1, 3], c: [2, 3] });
  });
});

describe("allDayDates", () => {
  it("reads the days in UTC with an exclusive end", () => {
    expect(allDayDates("2026-12-12T00:00:00Z", "2026-12-13T00:00:00Z")).toEqual(["2026-12-12"]);
    expect(allDayDates("2026-12-30T00:00:00Z", "2027-01-02T00:00:00Z")).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
    ]);
  });
});

describe("formatTimeRange", () => {
  it("uses the 24-hour clock with two digits", () => {
    expect(formatTimeRange(span(at(10, 9), at(10, 11, 30)))).toBe("09:00–11:30");
    expect(formatTimeRange(span(at(10, 14, 5), at(10, 16)))).toBe("14:05–16:00");
  });

  it("adds the dates when the span goes past midnight", () => {
    expect(formatTimeRange(span(at(29, 9), at(31, 10)))).toBe("29 dic 09:00–31 dic 10:00");
    expect(formatTimeRange(span(at(31, 22), at(1, 2, 0, 0, 2027)))).toBe("31 dic 22:00–1 ene 02:00");
  });
});

describe("isMultiDaySpan", () => {
  it("is true only past the midnight of the first day", () => {
    expect(isMultiDaySpan(span(at(10, 9), at(10, 18)))).toBe(false);
    expect(isMultiDaySpan(span(at(10, 22), at(11)))).toBe(false); // ends exactly at midnight
    expect(isMultiDaySpan(span(at(10, 22), at(11, 0, 30)))).toBe(true);
  });
});

describe("formatAllDayDates", () => {
  it("gives one date or the first and last", () => {
    expect(formatAllDayDates("2026-12-25T00:00:00Z", "2026-12-26T00:00:00Z")).toBe("25 dic");
    expect(formatAllDayDates("2026-12-30T00:00:00Z", "2027-01-02T00:00:00Z")).toBe("30 dic–1 ene");
  });
});

describe("longDayLabel", () => {
  it("names the day for screen readers", () => {
    expect(longDayLabel(at(10))).toBe("Jueves 10 de diciembre");
    expect(longDayLabel(at(13))).toBe("Domingo 13 de diciembre");
  });
});

describe("toCalendarItems and itemsOfDay", () => {
  const task = (id: string, start: Date | null): UserTask => ({
    id,
    name: id,
    projectId: "p1",
    projectName: "Web",
    clientName: "Luna",
    stageId: null,
    stageName: null,
    status: "Planning",
    priority: "Medium",
    dueDate: null,
    plannedStart: start?.toISOString() ?? null,
    plannedEnd: start ? new Date(start.getTime() + 3_600_000).toISOString() : null,
    planningId: start ? `block-${id}` : null,
    isAllDay: false,
    estimatedHours: null,
  });
  const event = (id: string, startsAt: string, endsAt: string, isAllDay: boolean) =>
    ({ id, title: id, startsAt, endsAt, isAllDay }) as CalendarEvent;

  it("skips unplanned tasks and puts all-day events first, then by time", () => {
    const items = toCalendarItems(
      [task("late", at(10, 15)), task("unplanned", null), task("early", at(10, 9))],
      [
        event("meeting", at(10, 11).toISOString(), at(10, 12).toISOString(), false),
        event("holiday", "2026-12-10T00:00:00Z", "2026-12-11T00:00:00Z", true),
        event("other day", at(11, 9).toISOString(), at(11, 10).toISOString(), false),
      ],
    );

    expect(items).toHaveLength(5);
    expect(itemsOfDay(items, at(10)).map((i) => (i.kind === "task" ? i.task.id : i.event.id))).toEqual([
      "holiday",
      "early",
      "meeting",
      "late",
    ]);
  });

  it("gives each block of a task its own item, and puts all-day blocks with the all-day items", () => {
    const allDay: UserTask = {
      ...task("logo", null),
      plannedStart: "2026-12-11T00:00:00Z",
      plannedEnd: "2026-12-12T00:00:00Z",
      planningId: "b2",
      isAllDay: true,
    };
    const items = toCalendarItems([{ ...task("logo", at(10, 9)), planningId: "b1" }, allDay], []);

    expect(items.map((i) => i.id)).toEqual(["task-b1", "task-b2"]);
    expect(itemsOfDay(items, at(10)).map((i) => i.id)).toEqual(["task-b1"]);
    // Read in UTC: in Montevideo the local date of 00:00 UTC is the day before.
    expect(itemsOfDay(items, at(11)).map((i) => i.id)).toEqual(["task-b2"]);
    expect(isAllDayItem(items[1])).toBe(true);
    expect(isBannerItem(items[1])).toBe(true);
  });
});

describe("itemsOfDay with items over several days", () => {
  it("lists them first on every day they cover", () => {
    const event = (id: string, start: Date, end: Date) =>
      ({ id, title: id, startsAt: start.toISOString(), endsAt: end.toISOString(), isAllDay: false }) as CalendarEvent;
    const items = toCalendarItems([], [event("morning", at(10, 8), at(10, 9)), event("trip", at(9, 9), at(11, 10))]);

    expect(itemsOfDay(items, at(10)).map((i) => i.id)).toEqual(["event-trip", "event-morning"]);
    expect(itemsOfDay(items, at(11)).map((i) => i.id)).toEqual(["event-trip"]);
    expect(itemsOfDay(items, at(12))).toEqual([]);
  });
});

describe("bannerLayout", () => {
  const timedEvent = (id: string, start: Date, end: Date) =>
    ({ id, title: id, startsAt: start.toISOString(), endsAt: end.toISOString(), isAllDay: false }) as CalendarEvent;
  const week = visibleRange("week", at(10)).days;
  const ids = (bars: ReturnType<typeof bannerLayout>) =>
    bars.map((b) => [b.item.id, b.first, b.span, b.lane, b.continuesBefore, b.continuesAfter]);

  it("spans each bar over its days and stacks the ones that share a day", () => {
    const items = toCalendarItems(
      [],
      [
        timedEvent("short", at(10, 9), at(10, 10)), // one day: stays in the hour grid
        timedEvent("a", at(8, 9), at(10, 10)), // Tue–Thu
        timedEvent("b", at(10, 20), at(11, 8)), // Thu–Fri, shares Thursday with a
        timedEvent("c", at(12, 9), at(13, 10)), // Sat–Sun, lane 1 is free again
        timedEvent("d", at(5, 9), at(15, 10)), // the whole week and beyond
      ],
    );

    expect(ids(bannerLayout(items, week))).toEqual([
      ["event-d", 0, 7, 0, true, true],
      ["event-a", 1, 3, 1, false, false],
      ["event-b", 3, 2, 2, false, false],
      ["event-c", 5, 2, 1, false, false],
    ]);
  });
});

describe("weekRowLayout", () => {
  const timedEvent = (id: string, start: Date, end: Date) =>
    ({ id, title: id, startsAt: start.toISOString(), endsAt: end.toISOString(), isAllDay: false }) as CalendarEvent;
  // Monday 28 December 2026 to Sunday 3 January 2027.
  const week = visibleRange("week", at(28)).days;
  const december = (day: Date) => day.getMonth() === 11;

  it("puts bars on top, fills the free lanes with one-day items and counts the rest", () => {
    const items = toCalendarItems(
      [],
      [
        timedEvent("trip", at(29, 9), at(2, 10, 0, 0, 2027)), // Tue 29 – Sat 2, cut at the 31st
        timedEvent("a", at(30, 8), at(30, 9)),
        timedEvent("b", at(30, 10), at(30, 11)),
        timedEvent("c", at(28, 10), at(28, 11)),
        timedEvent("january", at(1, 10, 0, 0, 2027), at(1, 11, 0, 0, 2027)), // other month: left out
      ],
    );

    const layout = weekRowLayout(items, week, december, 2);

    expect(layout.bars.map((b) => [b.item.id, b.first, b.span, b.lane, b.continuesAfter])).toEqual([
      ["event-trip", 1, 3, 0, true],
    ]);
    expect(layout.singles.map((s) => [s.item.id, s.column, s.lane])).toEqual([
      ["event-c", 0, 0], // Monday is free on the first lane
      ["event-a", 2, 1],
    ]);
    expect(layout.hidden).toEqual([0, 0, 1, 0, 0, 0, 0]); // "b" does not fit on Wednesday
  });
});

describe("minutesAt", () => {
  it("snaps the pointer down to the half hour, inside the day", () => {
    expect(minutesAt(0, 8)).toBe(8 * 60);
    expect(minutesAt(HOUR_HEIGHT * 2 + 10, 8)).toBe(10 * 60);
    expect(minutesAt(HOUR_HEIGHT * 2.6, 8)).toBe(10 * 60 + 30);
    expect(minutesAt(HOUR_HEIGHT * 40, 8)).toBe(23 * 60 + 30);
  });
});
