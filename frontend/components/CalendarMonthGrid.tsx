import { dayKey, isSameDay, itemsOfDay, longDayLabel, WEEKDAY_LABELS, type CalendarItem } from "../services/calendar";
import type { UserTask } from "../services/tasks";
import { CalendarEventBlock } from "./CalendarEventBlock";
import { CalendarTaskBlock } from "./CalendarTaskBlock";

/** Items a cell shows before "+N más" (Figma CalendarMonthCell). */
const VISIBLE_PER_DAY = 2;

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
};

/**
 * Figma month view: a cell per day with up to two items (all-day events first, then by time)
 * and "+N más". Days of the previous and next month only fill the weeks, as in Figma.
 */
export function CalendarMonthGrid({ days, month, items, now, onOpenTask, onShowDay }: CalendarMonthGridProps) {
  return (
    <div className="overflow-hidden rounded-[10px] border border-line bg-white">
      <div aria-hidden="true" className="grid grid-cols-7">
        {WEEKDAY_LABELS.map((label) => (
          <div key={label} className="py-2 text-center text-caption text-secondary uppercase">
            {label}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7">
        {days.map((day) => {
          const inMonth = day.getMonth() === month.getMonth();
          const today = isSameDay(day, now);
          const dayItems = inMonth ? itemsOfDay(items, day) : [];
          const hidden = dayItems.length - VISIBLE_PER_DAY;

          return (
            <section
              key={dayKey(day)}
              aria-label={longDayLabel(day)}
              aria-current={today ? "date" : undefined}
              className={`flex min-h-28 min-w-0 flex-col gap-1 border-t border-l border-line px-1 pt-1.5 pb-1 [&:nth-child(7n+1)]:border-l-0 ${
                inMonth ? "bg-white" : "bg-ash"
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex size-6 items-center justify-center rounded-full text-caption-strong ${
                  today ? "bg-green text-cream" : inMonth ? "text-green" : "text-secondary"
                }`}
              >
                {day.getDate()}
              </span>
              {dayItems.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {dayItems.slice(0, VISIBLE_PER_DAY).map((item) => (
                    <li key={item.id}>
                      {item.kind === "task" ? (
                        <CalendarTaskBlock
                          task={item.task}
                          format="compact"
                          onOpen={() => onOpenTask(item.task)}
                          className="w-full"
                        />
                      ) : (
                        <CalendarEventBlock event={item.event} format="compact" className="w-full" />
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {hidden > 0 && (
                <button
                  type="button"
                  onClick={() => onShowDay(day)}
                  aria-label={`Ver ${hidden} más del ${longDayLabel(day).toLowerCase()}`}
                  className="w-fit rounded-sm px-1 text-caption-strong text-green hover:bg-selected"
                >
                  +{hidden} más
                </button>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
