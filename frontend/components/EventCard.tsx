import Link from "next/link";
import { formatEventDates, LINK_TYPE_LABELS, linkHref, type CalendarEvent } from "../services/events";
import { EventDoneBadge, EventSyncBadge } from "./EventSyncStatus";

type EventCardProps = {
  event: CalendarEvent;
  /** Hidden where the link is the page itself, e.g. inside its task. */
  showLink?: boolean;
};

/** An event in a list: title (to its detail), dates, link and sync status. Pending events get a dashed red border. */
export function EventCard({ event, showLink = true }: EventCardProps) {
  const pending = event.syncStatus === "Pending";
  const href = event.link && linkHref(event.link);

  return (
    <article
      aria-label={event.title}
      className={`flex flex-col gap-2 rounded-[10px] border bg-white p-4 ${
        pending ? "border-dashed border-red" : "border-line"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className={`min-w-0 flex-1 text-small-strong break-words text-green ${event.isDone ? "line-through" : ""}`}>
          <Link href={`/events/${event.id}`} className="hover:underline">
            {event.title}
          </Link>
        </h3>
        {event.isDone && <EventDoneBadge />}
        <EventSyncBadge status={event.syncStatus} />
      </div>
      <p className="text-small text-green">{formatEventDates(event)}</p>
      {event.description && <p className="line-clamp-2 text-small text-secondary">{event.description}</p>}
      {showLink && (
        <p className="text-caption text-secondary">
          {event.link ? (
            <>
              {LINK_TYPE_LABELS[event.link.type]}:{" "}
              {href ? (
                <Link href={href} className="hover:text-green hover:underline">
                  {event.link.name ?? "—"}
                </Link>
              ) : (
                (event.link.name ?? "—")
              )}
            </>
          ) : (
            "Sin vínculo"
          )}
        </p>
      )}
    </article>
  );
}
