import {
  dayKey,
  isSameDay,
  longDayLabel,
  WEEKDAY_LABELS,
  weekRowLayout,
  type CalendarItem,
} from "../services/calendar";
import type { CalendarEvent } from "../services/events";
import type { UserTask } from "../services/tasks";
import { CalendarEventBlock } from "./CalendarEventBlock";
import { CalendarTaskBlock } from "./CalendarTaskBlock";
import { allowTaskDrop, droppedTaskKey } from "./calendarDrop";

/** Lines of items a cell shows before "+N más" (Figma CalendarMonthCell). */
const VISIBLE_LANES = 2;

// Day number, the item lanes (24 px, as the compact blocks), and "+N más" filling the rest.
const WEEK_ROWS = { gridTemplateRows: `auto repeat(${VISIBLE_LANES}, 24px) 1fr` };
const MORE_ROW = VISIBLE_LANES + 2;

type CalendarMonthGridProps = {
  /** Whole weeks around the month, Monday first (see visibleRange). */
  days: Date[];
  /** Any date of the month on screen: days of other months are dimmed and left empty. */
  month: Date;
  items: CalendarItem[];
  now: Date;
  onOpenTask: (task: UserTask) => void;
  /** "+N más": opens that day in the week view. */
  onShowDay: (day: Date) => void;
  /** Opens an event's summary; without it event blocks link to the event page. */
  onOpenEvent?: (event: CalendarEvent) => void;
  /** A click on an empty part of a day of the month: the month has no times, so the whole day. */
  onSelectDay?: (day: Date) => void;
  /** A task from "Tareas por planificar" dropped on a day of the month ("projectId:taskId"). */
  onDropTask?: (taskKey: string, day: Date) => void;
};

/**
 * Figma month view. Each week is a row of 7 cells sharing item lanes: all-day and multi-day
 * items are bars across their days on the upper lanes, as in Google Calendar, and each day's
 * other items fill the free lanes below, by time. What does not fit becomes "+N más".
 *
 * Each day is a labelled region holding its one-day items; the cell parts use display: contents
 * so they can sit in the week's grid. The bars of a week are a separate list, and their names
 * carry their dates.
 */
export function CalendarMonthGrid({
  days,
  month,
  items,
  now,
  onOpenTask,
  onShowDay,
  onOpenEvent,
  onSelectDay,
  onDropTask,
}: CalendarMonthGridProps) {
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  const inMonth = (day: Date) => day.getMonth() === month.getMonth();

  const block = (item: CalendarItem, className: string) =>
    item.kind === "task" ? (
      <CalendarTaskBlock task={item.task} format="compact" onOpen={() => onOpenTask(item.task)} className={className} />
    ) : (
      <CalendarEventBlock
        event={item.event}
        format="compact"
        onOpen={onOpenEvent && (() => onOpenEvent(item.event))}
        className={className}
      />
    );

  return (
    <div className="overflow-hidden rounded-[10px] border border-line bg-white">
      <div aria-hidden="true" className="grid grid-cols-7">
        {WEEKDAY_LABELS.map((label) => (
          <div key={label} className="py-2 text-center text-caption text-secondary uppercase">
            {label}
          </div>
        ))}
      </div>

      {weeks.map((week) => {
        const { bars, singles, hidden } = weekRowLayout(items, week, inMonth, VISIBLE_LANES);
        const firstShown = week.find(inMonth);

        return (
          <div key={dayKey(week[0])} className="grid min-h-28 grid-cols-7 gap-y-1" style={WEEK_ROWS}>
            {week.map((day, column) => {
              const shown = inMonth(day);
              const today = isSameDay(day, now);
              const daySingles = singles.filter((s) => s.column === column);
              const more = hidden[column];

              return (
                <section
                  key={dayKey(day)}
                  aria-label={longDayLabel(day)}
                  aria-current={today ? "date" : undefined}
                  className="contents"
                  // Drops on the cell or on its items bubble up here (display: contents keeps events).
                  onDragOver={shown && onDropTask ? allowTaskDrop : undefined}
                  onDrop={
                    shown && onDropTask
                      ? (e) => {
                          const key = droppedTaskKey(e);
                          if (key) onDropTask(key, day);
                        }
                      : undefined
                  }
                >
                  {/* The cell itself: border and background behind its column of lanes. A click
                      on it adds to that day (mouse shortcut; keyboard users have the button). */}
                  <div
                    aria-hidden="true"
                    data-day={dayKey(day)}
                    onClick={shown && onSelectDay ? () => onSelectDay(day) : undefined}
                    className={`border-t border-line ${column > 0 ? "border-l" : ""} ${shown ? "bg-white" : "bg-ash"}`}
                    style={{ gridColumn: column + 1, gridRow: "1 / -1" }}
                  />
                  <span
                    aria-hidden="true"
                    className={`mx-1 mt-1.5 flex size-6 items-center justify-center rounded-full text-caption-strong ${
                      today ? "bg-green text-cream" : shown ? "text-green" : "text-secondary"
                    }`}
                    style={{ gridColumn: column + 1, gridRow: 1 }}
                  >
                    {day.getDate()}
                  </span>
                  {daySingles.length > 0 && (
                    <ul className="contents">
                      {daySingles.map(({ item, lane }) => (
                        <li key={item.id} className="min-w-0 px-1" style={{ gridColumn: column + 1, gridRow: lane + 2 }}>
                          {block(item, "w-full")}
                        </li>
                      ))}
                    </ul>
                  )}
                  {more > 0 && (
                    <button
                      type="button"
                      onClick={() => onShowDay(day)}
                      aria-label={`Ver ${more} más del ${longDayLabel(day).toLowerCase()}`}
                      className="mx-1 mb-1 h-fit w-fit rounded-sm px-1 text-caption-strong text-green hover:bg-selected"
                      style={{ gridColumn: column + 1, gridRow: MORE_ROW }}
                    >
                      +{more} más
                    </button>
                  )}
                </section>
              );
            })}

            {bars.length > 0 && firstShown && (
              <ul aria-label={`Todo el día, semana del ${longDayLabel(firstShown).toLowerCase()}`} className="contents">
                {bars.map(({ item, first, span, lane, continuesBefore, continuesAfter }) => (
                  <li
                    key={item.id}
                    className={`min-w-0 ${continuesBefore ? "" : "pl-1"} ${continuesAfter ? "" : "pr-1"}`}
                    style={{ gridColumn: `${first + 1} / span ${span}`, gridRow: lane + 2 }}
                  >
                    {block(
                      item,
                      `w-full ${continuesBefore ? "rounded-l-none" : ""} ${continuesAfter ? "rounded-r-none" : ""}`,
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
