"use client";

import { useLayoutEffect, useState } from "react";
import { Button } from "./Button";
import type { CalendarEvent } from "../services/events";
import type { EventFormLink } from "./EventForm";
import { NewEventModal } from "./NewEventModal";

type ScheduleEventButtonProps = {
  /** Entity to link the event to ("Agendar evento"); without it the button is "Nuevo evento". */
  link?: EventFormLink;
  /** Due date of the entity, suggested as the event date. */
  dueDate?: string | null;
  /** Called when an event is created or its sync status changes, e.g. to reload a list of events. */
  onSaved?: (event: CalendarEvent) => void;
};

/** "Agendar evento" / "Nuevo evento": opens the event modal over the current page. */
export function ScheduleEventButton({ link, dueDate, onSaved }: ScheduleEventButtonProps) {
  const [open, setOpen] = useState(false);

  // cacheComponents hides the page instead of unmounting it: close the modal when leaving.
  useLayoutEffect(() => () => setOpen(false), []);

  return (
    <>
      {link ? (
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Agendar evento
        </Button>
      ) : (
        <Button icon="plus" onClick={() => setOpen(true)}>
          Nuevo evento
        </Button>
      )}
      {open && <NewEventModal link={link} suggestedDate={dueDate} onClose={() => setOpen(false)} onSaved={onSaved} />}
    </>
  );
}
