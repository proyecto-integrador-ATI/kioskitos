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

/** Drag data type of a task dragged from "Tareas por planificar"; its value is "projectId:taskId". */
export const TASK_DRAG_TYPE = "application/x-kioskitos-task";

/** Clicks and drops on the week grid snap to half hours. */
export const SLOT_MINUTES = 30;

/**
 * Minutes since midnight at `y` pixels from the top of the week grid's first hour, snapped down
 * to the half hour and kept inside the day.
 */
export function minutesAt(y: number, firstHour: number): number {
  const minutes = firstHour * 60 + (y / HOUR_HEIGHT) * 60;
  const snapped = Math.floor(minutes / SLOT_MINUTES) * SLOT_MINUTES;
  return Math.min(Math.max(snapped, 0), 24 * 60 - SLOT_MINUTES);
}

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

/**
 * True when the span reaches past the midnight of the day it starts on. Ending exactly at the
 * next midnight still counts as one day (the end is exclusive).
 */
export const isMultiDaySpan = (span: TimeSpan) => dayKey(span.start) !== dayKey(new Date(span.end.getTime() - 1));

/** "12 dic", or "29 dic–31 dic" for an all-day event of several days (dates read in UTC, see allDayDates). */
export function formatAllDayDates(startsAt: string, endsAt: string): string {
  const dates = allDayDates(startsAt, endsAt);
  const short = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 3)}`;
  if (dates.length === 0) return "";
  const first = short(dates[0]);
  return dates.length === 1 ? first : `${first}–${short(dates[dates.length - 1])}`;
}

/** "09:00" in local time, 24-hour clock. */
export const formatTime = (d: Date) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/**
 * "09:00–11:00" in local time, 24-hour clock. A span over several days carries its dates:
 * "29 dic 09:00–31 dic 10:00".
 */
export function formatTimeRange(span: TimeSpan): string {
  if (!isMultiDaySpan(span)) return `${formatTime(span.start)}–${formatTime(span.end)}`;
  const dateTime = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${formatTime(d)}`;
  return `${dateTime(span.start)}–${dateTime(span.end)}`;
}

/** "Jueves 10 de diciembre": the name of a day column or month cell for screen readers. */
export function longDayLabel(date: Date): string {
  const weekday = WEEKDAY_NAMES[date.getDay()];
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${date.getDate()} de ${MONTHS[date.getMonth()]}`;
}

/**
 * What the calendar draws: a planning block of a task or an event, with its span as local dates.
 * A task planned several times gives one item per block.
 */
export type CalendarItem =
  | { kind: "task"; id: string; task: UserTask; start: Date; end: Date; allDay: boolean }
  | { kind: "event"; id: string; event: CalendarEvent; start: Date; end: Date; allDay: boolean };

/** Planning blocks and events as calendar items. Task rows without a block are skipped. */
export function toCalendarItems(tasks: UserTask[], events: CalendarEvent[]): CalendarItem[] {
  const taskItems: CalendarItem[] = tasks
    .filter((task) => task.plannedStart && task.plannedEnd)
    .map((task) => ({
      kind: "task",
      // The block id: the same task can be on the calendar more than once.
      id: `task-${task.planningId ?? task.id}`,
      task,
      start: new Date(task.plannedStart!),
      end: new Date(task.plannedEnd!),
      allDay: task.isAllDay,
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

export const isAllDayItem = (item: CalendarItem) => item.allDay;

/** The item's UTC start and end as the API sent them. */
const apiDates = (item: CalendarItem) =>
  item.kind === "event"
    ? { startsAt: item.event.startsAt, endsAt: item.event.endsAt }
    : { startsAt: item.task.plannedStart!, endsAt: item.task.plannedEnd! };

/**
 * Items drawn as a bar across the days they cover, as Google Calendar does: all-day events and
 * timed items that go past midnight. A tall block per day would hide when they start and end.
 */
export const isBannerItem = (item: CalendarItem) => isAllDayItem(item) || isMultiDaySpan(item);

/** Whether the item covers that local day (all-day items by their UTC date, see allDayDates). */
function coversDay(item: CalendarItem, day: Date): boolean {
  if (item.allDay) {
    const { startsAt, endsAt } = apiDates(item);
    return allDayDates(startsAt, endsAt).includes(dayKey(day));
  }
  return clipToDay(item, day) !== null;
}

/**
 * Items shown on a day: bars (all-day and multi-day items) that cover it first, then the items
 * of that day alone; each group by start time.
 */
export function itemsOfDay(items: CalendarItem[], day: Date): CalendarItem[] {
  const byStart = (a: CalendarItem, b: CalendarItem) => a.start.getTime() - b.start.getTime();
  const onDay = items.filter((item) => coversDay(item, day));
  return [...onDay.filter(isBannerItem).sort(byStart), ...onDay.filter((item) => !isBannerItem(item)).sort(byStart)];
}

/** A bar of the "all day" row: the columns it spans in the week and the row ("lane") it takes. */
export type BannerBar = {
  item: CalendarItem;
  /** Index of the first day it covers in the visible days. */
  first: number;
  /** Number of consecutive days it covers. */
  span: number;
  lane: number;
  /** It started before the first visible day / ends after the last one: drawn without that rounded end. */
  continuesBefore: boolean;
  continuesAfter: boolean;
};

/**
 * Layout of the "all day" row: each bar spans the days it covers, and bars that share a day go
 * in different lanes. Earlier and then longer bars take the upper lanes, as in Google Calendar.
 */
export function bannerLayout(items: CalendarItem[], days: Date[]): BannerBar[] {
  const bars = items.filter(isBannerItem).flatMap((item) => {
    const covered = days.flatMap((day, i) => (coversDay(item, day) ? [i] : []));
    if (covered.length === 0) return [];
    const first = covered[0];
    const last = covered[covered.length - 1];
    return [
      {
        item,
        first,
        span: last - first + 1,
        lane: 0,
        continuesBefore: first === 0 && coversDay(item, addDaysTo(days[0], -1)),
        continuesAfter: last === days.length - 1 && coversDay(item, addDaysTo(days[last], 1)),
      },
    ];
  });

  bars.sort((a, b) => a.first - b.first || b.span - a.span || a.item.start.getTime() - b.item.start.getTime());
  const laneEnds: number[] = []; // first free column of each lane
  for (const bar of bars) {
    let lane = laneEnds.findIndex((end) => end <= bar.first);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = bar.first + bar.span;
    bar.lane = lane;
  }
  return bars;
}

/** A one-day item of a month week row, in the lane (line of the cell) it takes. */
export type PlacedItem = { item: CalendarItem; column: number; lane: number };

/** Layout of one week row of the month view; only the lanes that fit are returned. */
export type WeekRowLayout = {
  /** Bars cut to the days shown (days of other months stay empty). */
  bars: BannerBar[];
  singles: PlacedItem[];
  /** Per column: items of that day that did not fit, for "+N más". */
  hidden: number[];
};

/**
 * Month view, one week: bars (all-day and multi-day items) take the upper lanes across their
 * days, as in Google Calendar; each day's other items fill its free lanes below, by start time.
 * What falls past `lanes` is only counted, per day. `shown` leaves days of other months empty.
 */
export function weekRowLayout(
  items: CalendarItem[],
  days: Date[],
  shown: (day: Date) => boolean,
  lanes: number,
): WeekRowLayout {
  const hidden = days.map(() => 0);
  const columns = days.flatMap((day, i) => (shown(day) ? [i] : []));
  if (columns.length === 0) return { bars: [], singles: [], hidden };
  const firstShown = columns[0];
  const lastShown = columns[columns.length - 1];

  const occupied: boolean[][] = []; // occupied[lane][column]
  const isFree = (lane: number, from: number, to: number) => {
    for (let c = from; c <= to; c++) if (occupied[lane]?.[c]) return false;
    return true;
  };
  /** Takes the first lane free over the columns; returns it. */
  const place = (from: number, to: number) => {
    let lane = 0;
    while (!isFree(lane, from, to)) lane++;
    occupied[lane] ??= days.map(() => false);
    for (let c = from; c <= to; c++) occupied[lane][c] = true;
    return lane;
  };

  // Cut each bar to the days shown, then lay them out again: the cut may free lanes.
  const cut = bannerLayout(items, days).flatMap((bar) => {
    const last = bar.first + bar.span - 1;
    const from = Math.max(bar.first, firstShown);
    const to = Math.min(last, lastShown);
    if (from > to) return [];
    return [
      {
        ...bar,
        first: from,
        span: to - from + 1,
        continuesBefore: bar.continuesBefore || from > bar.first,
        continuesAfter: bar.continuesAfter || to < last,
      },
    ];
  });
  cut.sort((a, b) => a.first - b.first || b.span - a.span || a.item.start.getTime() - b.item.start.getTime());

  const bars: BannerBar[] = [];
  for (const bar of cut) {
    const to = bar.first + bar.span - 1;
    const lane = place(bar.first, to);
    if (lane < lanes) bars.push({ ...bar, lane });
    else for (let c = bar.first; c <= to; c++) hidden[c]++;
  }

  const singles: PlacedItem[] = [];
  for (const column of columns) {
    for (const item of itemsOfDay(items, days[column]).filter((i) => !isBannerItem(i))) {
      const lane = place(column, column);
      if (lane < lanes) singles.push({ item, column, lane });
      else hidden[column]++;
    }
  }

  return { bars, singles, hidden };
}

