"use client";

import { useState } from "react";
import {
  createEvent,
  createEventErrorMessage,
  formatEventDates,
  type CalendarEvent,
  type CreateEventInput,
} from "../services/events";
import { Button, ButtonLink } from "./Button";
import { EventForm, type EventFormLink } from "./EventForm";
import { EventSyncPanel } from "./EventSyncStatus";
import { Modal, ModalActions } from "./Modal";

type NewEventModalProps = {
  /** Entity the event starts linked to ("Agendar evento"); none for "Nuevo evento". */
  link?: EventFormLink;
  /** Date to start from, e.g. the due date of the linked entity ("YYYY-MM-DD"). */
  suggestedDate?: string | null;
  onClose: () => void;
};

/**
 * Creates an event without leaving the page. After saving it shows the result in place: whether
 * it is in Google Calendar or pending, with the retry.
 */
export function NewEventModal({ link, suggestedDate, onClose }: NewEventModalProps) {
  const [created, setCreated] = useState<CalendarEvent | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (created) {
    return (
      <Modal title="Evento creado" onClose={onClose}>
        <div className="flex flex-col gap-4">
          <p className="text-small text-green">
            <span className="text-small-strong">{created.title}</span> · {formatEventDates(created)}
          </p>
          <EventSyncPanel event={created} onSynced={setCreated} />
        </div>
        <ModalActions>
          <ButtonLink variant="ghost" href={`/events/${created.id}`}>
            Ver evento
          </ButtonLink>
          <Button onClick={onClose} autoFocus>
            Listo
          </Button>
        </ModalActions>
      </Modal>
    );
  }

  async function save(input: CreateEventInput) {
    setSubmitting(true);
    try {
      setCreated(await createEvent(input));
      return null;
    } catch (err) {
      return createEventErrorMessage(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title={link ? "Agendar evento" : "Nuevo evento"} onClose={onClose} busy={submitting}>
      <EventForm
        initialLink={link}
        suggestedDate={suggestedDate ?? undefined}
        onCancel={onClose}
        onSubmit={save}
      />
    </Modal>
  );
}
