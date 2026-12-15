// Date math of the planning calendar (Figma "Planificación"). Pure functions in the user's local
// time: the grid shows local days and hours, while the API speaks UTC instants.

import { todayIso } from "./dates";
import type { CalendarEvent } from "./events";
import type { UserTask } from "./tasks";

export type CalendarView = "week" | "month";

/** Pixels of one hour in the week grid (Figma CalendarWeekGrid: 48px per hour). */
export const HOUR_HEIGHT = 48;

/** Hours the week grid always shows: from 08:00 to 19:00 (the last row is 18:00–19:00). */
export const DEFAULT_HOURS = { first: 8, last: 19 } as const;

/** Shortest block, so a 15-minute task is still readable and clickable. */
export const MIN_BLOCK_HEIGHT = HOUR_HEIGHT / 2;

/** Column headers, Monday first. */
export const WEEKDAY_LABELS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

const WEEKDAY_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** A stretch of time; end is exclusive. */
export type TimeSpan = { start: Date; end: Date };

/** Visible days of a view: [start, end) and each day at local midnight. */
export type CalendarRange = { start: Date; end: Date; days: Date[] };

export const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** Adds calendar days. Going through the date parts keeps midnight on daylight saving changes. */
export const addDaysTo = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** Monday of the date's week, at midnight. */
export function startOfWeek(date: Date): Date {
  const mondayBased = (date.getDay() + 6) % 7; // getDay() is 0 on Sunday
  return addDaysTo(date, -mondayBased);
}

export const startOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);

export const isSameDay = (a: Date, b: Date) => dayKey(a) === dayKey(b);

/** "YYYY-MM-DD" of the local day: a stable key for lists and tests. */
export const dayKey = (date: Date) => todayIso(date);

/**
 * Days the view shows. Week: Monday to Sunday. Month: whole weeks from the Monday on or before
 * the 1st to the Sunday on or after the last day, so 4 to 6 rows.
 */
export function visibleRange(view: CalendarView, anchor: Date): CalendarRange {
  const start =
    view === "week" ? startOfWeek(anchor) : startOfWeek(startOfMonth(anchor));
  const end =
    view === "week"
      ? addDaysTo(start, 7)
      : addDaysTo(startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)), 7);

  const days: Date[] = [];
  for (let day = start; day < end; day = addDaysTo(day, 1)) days.push(day);
  return { start, end, days };
}

/** The date to show after pressing "previous" (-1) or "next" (1). */
export function shiftAnchor(view: CalendarView, anchor: Date, step: -1 | 1): Date {
  return view === "week"
    ? addDaysTo(startOfWeek(anchor), 7 * step)
    : new Date(anchor.getFullYear(), anchor.getMonth() + step, 1);
}

/**
 * Title of the period: "7 – 13 de diciembre de 2026", "30 de noviembre – 6 de diciembre de 2026",
 * "29 de diciembre de 2025 – 4 de enero de 2026" or, for the month, "Diciembre de 2026".
 */
export function periodLabel(view: CalendarView, anchor: Date): string {
  if (view === "month") {
    const month = MONTHS[anchor.getMonth()];
    return `${month.charAt(0).toUpperCase()}${month.slice(1)} de ${anchor.getFullYear()}`;
  }

  const first = startOfWeek(anchor);
  const last = addDaysTo(first, 6);
  const dayMonth = (d: Date) => `${d.getDate()} de ${MONTHS[d.getMonth()]}`;

  if (first.getFullYear() !== last.getFullYear()) {
    return `${dayMonth(first)} de ${first.getFullYear()} – ${dayMonth(last)} de ${last.getFullYear()}`;
  }
  if (first.getMonth() !== last.getMonth()) {
    return `${dayMonth(first)} – ${dayMonth(last)} de ${last.getFullYear()}`;
  }
  return `${first.getDate()} – ${dayMonth(last)} de ${last.getFullYear()}`;
}

/** The part of the span that falls on that local day, or null if it does not touch it. */
export function clipToDay(span: TimeSpan, day: Date): TimeSpan | null {
  const dayStart = startOfDay(day);
  const dayEnd = addDaysTo(dayStart, 1);
  if (span.end <= dayStart || span.start >= dayEnd) return null;
  return {
    start: span.start > dayStart ? span.start : dayStart,
    end: span.end < dayEnd ? span.end : dayEnd,
  };
}

/** Hours since that day's midnight, with minutes as a fraction (10:30 → 10.5; next midnight → 24). */
function hoursIntoDay(date: Date, day: Date): number {
  return (date.getTime() - startOfDay(day).getTime()) / 3_600_000;
}

/**
 * Hours the week grid must show: the default 08–19, stretched to whole hours so that no timed
 * item of the visible days is hidden (a 07:30 task makes the grid start at 07:00).
 */
export function hourRange(spans: TimeSpan[], days: Date[]): { first: number; last: number } {
  let first: number = DEFAULT_HOURS.first;
  let last: number = DEFAULT_HOURS.last;
  for (const day of days) {
    for (const span of spans) {
      const clipped = clipToDay(span, day);
      if (!clipped) continue;
      first = Math.min(first, Math.floor(hoursIntoDay(clipped.start, day)));
      last = Math.max(last, Math.ceil(hoursIntoDay(clipped.end, day)));
    }
  }
  return { first, last };
}

/**
 * Where a block goes inside its day column, in pixels from the top of the first hour.
 * Expects the span already clipped to that day.
 */
export function blockGeometry(span: TimeSpan, day: Date, firstHour: number): { top: number; height: number } {
  const top = (hoursIntoDay(span.start, day) - firstHour) * HOUR_HEIGHT;
  const height = ((span.end.getTime() - span.start.getTime()) / 3_600_000) * HOUR_HEIGHT;
  return { top, height: Math.max(height, MIN_BLOCK_HEIGHT) };
}

/** A block with the column it takes inside its group of overlapping blocks. */
export type PlacedBlock<T> = { item: T; column: number; columns: number };

/**
 * Side-by-side layout of one day's blocks: blocks that overlap (directly or through others)
 * share the width; each takes the first column that is free when it starts.
 */
export function layoutColumns<T extends TimeSpan>(items: T[]): PlacedBlock<T>[] {
  const sorted = [...items].sort(
    (a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime(),
  );
  const placed: PlacedBlock<T>[] = [];
  let group: PlacedBlock<T>[] = [];
  let columnEnds: Date[] = [];
  let groupEnd: Date | null = null;

  const closeGroup = () => {
    for (const block of group) block.columns = columnEnds.length;
    group = [];
    columnEnds = [];
    groupEnd = null;
  };

  for (const item of sorted) {
    if (groupEnd && item.start >= groupEnd) closeGroup();

    let column = columnEnds.findIndex((end) => end <= item.start);
    if (column === -1) {
      column = columnEnds.length;
      columnEnds.push(item.end);
    } else {
      columnEnds[column] = item.end;
    }

    const block = { item, column, columns: 0 };
    group.push(block);
    placed.push(block);
    if (!groupEnd || item.end > groupEnd) groupEnd = item.end;
  }
  closeGroup();

  return placed;
}

/**
 * Days ("YYYY-MM-DD") an all-day event covers. The API stores them as UTC midnights with an
 * exclusive end, so the date is read in UTC: in Montevideo the local date would be the day before.
 */
export function allDayDates(startsAt: string, endsAt: string): string[] {
  const dates: string[] = [];
  const end = new Date(endsAt).getTime();
  for (let t = new Date(startsAt).getTime(); t < end; t += 86_400_000) {
    dates.push(new Date(t).toISOString().slice(0, 10));
  }
  return dates;
}

/** "09:00–11:00" in local time, 24-hour clock. */
export function formatTimeRange(span: TimeSpan): string {
  const time = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return `${time(span.start)}–${time(span.end)}`;
}

/** "Jueves 10 de diciembre": the name of a day column or month cell for screen readers. */
export function longDayLabel(date: Date): string {
  const weekday = WEEKDAY_NAMES[date.getDay()];
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${date.getDate()} de ${MONTHS[date.getMonth()]}`;
}

/** What the calendar draws: a planned task or an event, with its span as local dates. */
export type CalendarItem =
  | { kind: "task"; id: string; task: UserTask; start: Date; end: Date }
  | { kind: "event"; id: string; event: CalendarEvent; start: Date; end: Date; allDay: boolean };

/** Planned tasks and events as calendar items. Tasks without a slot are skipped. */
export function toCalendarItems(tasks: UserTask[], events: CalendarEvent[]): CalendarItem[] {
  const taskItems: CalendarItem[] = tasks
    .filter((task) => task.plannedStart && task.plannedEnd)
    .map((task) => ({
      kind: "task",
      id: `task-${task.id}`,
      task,
      start: new Date(task.plannedStart!),
      end: new Date(task.plannedEnd!),
    }));
  const eventItems: CalendarItem[] = events.map((event) => ({
    kind: "event",
    id: `event-${event.id}`,
    event,
    start: new Date(event.startsAt),
    end: new Date(event.endsAt),
    allDay: event.isAllDay,
  }));
  return [...taskItems, ...eventItems];
}

export const isAllDayItem = (item: CalendarItem) => item.kind === "event" && item.allDay;

/**
 * Items shown on a day: all-day events that cover it (read by UTC date, see allDayDates) first,
 * then the timed items that touch it, by start time.
 */
export function itemsOfDay(items: CalendarItem[], day: Date): CalendarItem[] {
  const key = dayKey(day);
  const allDay = items.filter(
    (item) => item.kind === "event" && item.allDay && allDayDates(item.event.startsAt, item.event.endsAt).includes(key),
  );
  const timed = items
    .filter((item) => !isAllDayItem(item) && clipToDay(item, day) !== null)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  return [...allDay, ...timed];
}
