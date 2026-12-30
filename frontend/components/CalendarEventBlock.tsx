import type { CSSProperties } from "react";
import Link from "next/link";
import { formatAllDayDates, formatTime, formatTimeRange, isMultiDaySpan } from "../services/calendar";
import type { CalendarEvent } from "../services/events";
import { Icon } from "./Icon";

type CalendarEventBlockProps = {
  event: CalendarEvent;
  /** "timed" fills its slot in the week grid; "compact" is one line, for the "all day" row and month cells. */
  format?: "timed" | "compact";
  /** Opens the event's summary. Without it the block links to the event page. */
  onOpen?: () => void;
  className?: string;
  style?: CSSProperties;
};

/**
 * Figma "CalendarEventBlock": a Google Calendar event in the planning calendar. The dashed blue
 * border, the calendar icon and the "Google Calendar" label set it apart from Kioskitos tasks.
 * It opens the event's summary, or links to the event page where there is no summary.
 */
export function CalendarEventBlock({ event, format = "timed", onOpen, className = "", style }: CalendarEventBlockProps) {
  const span = { start: new Date(event.startsAt), end: new Date(event.endsAt) };
  // The dates matter in the "all day" row, where a bar is not inside a day column.
  const when = event.isAllDay
    ? `todo el día, ${formatAllDayDates(event.startsAt, event.endsAt)}`
    : formatTimeRange(span);
  // A bar over several days says when it starts, as Google Calendar does.
  const startTime = !event.isAllDay && isMultiDaySpan(span) ? formatTime(span.start) : null;

  const props = {
    "aria-label": `${event.title}, evento de Google Calendar, ${when.replace("–", " a ")}`,
    title: `${event.title} · ${when}`,
    style,
    className: `flex overflow-hidden rounded-md border border-dashed border-blue bg-ash px-2 text-left hover:bg-white ${
      format === "compact" ? "h-6 items-center gap-1" : "h-full flex-col gap-0.5 pt-1.5 pb-1"
    } ${className}`,
  };
  const content = (
    <>
      {format === "compact" ? (
        <>
          <Icon name="calendar" size={12} />
          {startTime && <span className="shrink-0 text-caption text-secondary">{startTime}</span>}
          <span className="min-w-0 flex-1 truncate text-caption-strong text-green">{event.title}</span>
        </>
      ) : (
        <>
          <span className="truncate text-caption text-secondary">{when}</span>
          <span className="text-small-strong break-words text-green">{event.title}</span>
          <span className="flex items-center gap-1 text-caption text-secondary">
            <Icon name="calendar" size={12} />
            Google Calendar
          </span>
        </>
      )}
    </>
  );

  return onOpen ? (
    <button type="button" onClick={onOpen} {...props}>
      {content}
    </button>
  ) : (
    <Link href={`/events/${event.id}`} {...props}>
      {content}
    </Link>
  );
}
