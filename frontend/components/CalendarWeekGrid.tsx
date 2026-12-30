import type { MouseEvent } from "react";
import {
  bannerLayout,
  blockGeometry,
  clipToDay,
  dayKey,
  HOUR_HEIGHT,
  hourRange,
  isBannerItem,
  isSameDay,
  layoutColumns,
  longDayLabel,
  minutesAt,
  WEEKDAY_LABELS,
  type CalendarItem,
} from "../services/calendar";
import type { CalendarEvent } from "../services/events";
import type { UserTask } from "../services/tasks";
import { CalendarEventBlock } from "./CalendarEventBlock";
import { CalendarTaskBlock } from "./CalendarTaskBlock";
import { allowTaskDrop, droppedTaskKey } from "./calendarDrop";

// Hour gutter + 7 equal day columns (Figma: 56 px + 7 × 104 px).
const COLUMNS = "grid grid-cols-[56px_repeat(7,minmax(0,1fr))]";

/** Blocks of 2 h or more write their status (Figma "Mostrar estado"). */
const SHOW_STATUS_FROM_MS = 2 * 3_600_000;

const hourLabel = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

type CalendarWeekGridProps = {
  /** The 7 days of the week, Monday first, at local midnight. */
  days: Date[];
  items: CalendarItem[];
  /** Current time: marks today's column and draws the "now" line. */
  now: Date;
  onOpenTask: (task: UserTask) => void;
  /** Opens an event's summary; without it event blocks link to the event page. */
  onOpenEvent?: (event: CalendarEvent) => void;
  /** A click on an empty part of the grid: the day and the half hour, or null in the "all day" row. */
  onSelectSlot?: (day: Date, startMinutes: number | null) => void;
  /** A task from "Tareas por planificar" dropped on the grid ("projectId:taskId"). */
  onDropTask?: (taskKey: string, day: Date, startMinutes: number | null) => void;
};

/** Whether a click landed on an empty part of the grid, not on a block. */
const onEmptySpace = (e: MouseEvent) => !(e.target as Element).closest("li");

/** Day column of the "all day" row under the pointer (the row is one element across the 7 days). */
function columnAt(e: { clientX: number; currentTarget: Element }, days: number): number {
  const rect = e.currentTarget.getBoundingClientRect();
  if (rect.width === 0) return 0;
  return Math.min(days - 1, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * days)));
}

/**
 * Figma "CalendarWeekGrid": day headers, an "all day" row and the hour grid, with the tasks and
 * events placed by their time. Overlapping blocks share the column side by side. Each day column
 * is a labelled list, so screen readers get the blocks day by day and in time order.
 */
export function CalendarWeekGrid({
  days,
  items,
  now,
  onOpenTask,
  onOpenEvent,
  onSelectSlot,
  onDropTask,
}: CalendarWeekGridProps) {
  // All-day and multi-day items go to the "all day" row as bars; the hour grid keeps the rest.
  const timed = items.filter((item) => !isBannerItem(item));
  const bars = bannerLayout(items, days);
  const { first, last } = hourRange(timed, days);
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const bodyHeight = hours.length * HOUR_HEIGHT;

  return (
    <div className="overflow-hidden rounded-[10px] border border-line bg-white">
      {/* Visual headers; the day columns below carry the same names for screen readers. */}
      <div aria-hidden="true" className={`${COLUMNS} h-14`}>
        <div />
        {days.map((day, i) => {
          const today = isSameDay(day, now);
          return (
            <div
              key={dayKey(day)}
              className={`flex flex-col items-center justify-center gap-1 border-l border-line ${today ? "bg-selected/40" : ""}`}
            >
              <span className="text-caption text-secondary uppercase">{WEEKDAY_LABELS[i]}</span>
              <span
                className={`flex size-7 items-center justify-center rounded-full text-small-strong ${
                  today ? "bg-green text-cream" : "text-green"
                }`}
              >
                {day.getDate()}
              </span>
            </div>
          );
        })}
      </div>

      <div className={`${COLUMNS} min-h-10`}>
        <div className="flex items-center justify-end border-t border-line pr-2 text-right text-caption leading-[14px] text-secondary">
          Todo el día
        </div>
        <div
          className="relative col-span-7 min-w-0"
          onClick={onSelectSlot && ((e) => onEmptySpace(e) && onSelectSlot(days[columnAt(e, days.length)], null))}
          onDragOver={onDropTask && allowTaskDrop}
          onDrop={
            onDropTask &&
            ((e) => {
              const key = droppedTaskKey(e);
              if (key) onDropTask(key, days[columnAt(e, days.length)], null);
            })
          }
        >
          {/* Day columns behind the bars: borders and today's background. */}
          <div aria-hidden="true" className="absolute inset-0 grid grid-cols-7">
            {days.map((day) => (
              <div
                key={dayKey(day)}
                className={`border-t border-l border-line ${isSameDay(day, now) ? "bg-selected/40" : ""}`}
              />
            ))}
          </div>
          {/* Each bar spans the columns of its days; bars that share a day stack in lanes. */}
          <ul aria-label="Todo el día" className="relative grid grid-cols-7 gap-y-1 py-1">
            {bars.map(({ item, first: column, span, lane, continuesBefore, continuesAfter }) => {
              const ends = `${continuesBefore ? "rounded-l-none" : ""} ${continuesAfter ? "rounded-r-none" : ""}`;
              return (
                <li
                  key={item.id}
                  className={`min-w-0 ${continuesBefore ? "" : "pl-1"} ${continuesAfter ? "" : "pr-1"}`}
                  style={{ gridColumn: `${column + 1} / span ${span}`, gridRow: lane + 1 }}
                >
                  {item.kind === "task" ? (
                    <CalendarTaskBlock
                      task={item.task}
                      format="compact"
                      onOpen={() => onOpenTask(item.task)}
                      className={`w-full ${ends}`}
                    />
                  ) : (
                    <CalendarEventBlock
                      event={item.event}
                      format="compact"
                      onOpen={onOpenEvent && (() => onOpenEvent(item.event))}
                      className={`w-full ${ends}`}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className={COLUMNS}>
        <div>
          {hours.map((hour) => (
            <div key={hour} className="flex justify-end pt-0.5 pr-2 text-caption text-secondary" style={{ height: HOUR_HEIGHT }}>
              {hourLabel(hour)}
            </div>
          ))}
        </div>

        {days.map((day) => {
          const today = isSameDay(day, now);
          const placed = layoutColumns(
            timed.flatMap((item) => {
              const clipped = clipToDay(item, day);
              return clipped ? [{ ...clipped, item }] : [];
            }),
          );
          const nowTop = (now.getHours() + now.getMinutes() / 60 - first) * HOUR_HEIGHT;
          const minutesUnder = (e: { clientY: number; currentTarget: Element }) =>
            minutesAt(e.clientY - e.currentTarget.getBoundingClientRect().top, first);

          return (
            <div
              key={dayKey(day)}
              data-day={dayKey(day)}
              className={`relative border-l border-line ${today ? "bg-selected/40" : ""}`}
              style={{ height: bodyHeight }}
              // Mouse shortcut to "Agregar" at that time; keyboard users have the button.
              onClick={onSelectSlot && ((e) => onEmptySpace(e) && onSelectSlot(day, minutesUnder(e)))}
              onDragOver={onDropTask && allowTaskDrop}
              onDrop={
                onDropTask &&
                ((e) => {
                  const key = droppedTaskKey(e);
                  if (key) onDropTask(key, day, minutesUnder(e));
                })
              }
            >
              {/* Hour lines. */}
              {hours.map((hour) => (
                <div key={hour} aria-hidden="true" className="border-t border-line" style={{ height: HOUR_HEIGHT }} />
              ))}

              {/* 4 px inside each side of the column, as in Figma (x = column + 4, width 96 of 104). */}
              <ul
                aria-label={longDayLabel(day)}
                aria-current={today ? "date" : undefined}
                className="absolute inset-y-0 right-1 left-1"
              >
                {placed.map(({ item: clipped, column, columns }) => {
                  const { item } = clipped;
                  const { top, height } = blockGeometry(clipped, day, first);
                  // Side by side: each overlapping block takes an equal share, with a 2 px gap.
                  const style = { top, height, left: `${(column / columns) * 100}%`, width: `${100 / columns}%` };
                  return (
                    <li key={item.id} className={`absolute ${columns > 1 ? "pr-0.5" : ""}`} style={style}>
                      {item.kind === "task" ? (
                        <CalendarTaskBlock
                          task={item.task}
                          showStatus={clipped.end.getTime() - clipped.start.getTime() >= SHOW_STATUS_FROM_MS}
                          onOpen={() => onOpenTask(item.task)}
                          className="w-full"
                        />
                      ) : (
                        <CalendarEventBlock
                          event={item.event}
                          onOpen={onOpenEvent && (() => onOpenEvent(item.event))}
                          className="w-full"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>

              {today && nowTop >= 0 && nowTop <= bodyHeight && (
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-10" style={{ top: nowTop }}>
                  <div className="absolute -top-1 -left-1 size-2 rounded-full bg-green" />
                  <div className="h-0.5 bg-green" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
