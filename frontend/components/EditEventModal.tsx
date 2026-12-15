"use client";

import { useState } from "react";
import { updateEvent, updateEventErrorMessage, type CalendarEvent } from "../services/events";
import { EventForm, type EventFormInput } from "./EventForm";
import { Modal } from "./Modal";

type EditEventModalProps = {
  event: CalendarEvent;
  onClose: () => void;
  /** Called with the saved event, which may be pending if Google Calendar could not be updated. */
  onSaved: (event: CalendarEvent) => void;
};

/** "Editar evento": the event form filled with the event. Closes itself once the change is saved. */
export function EditEventModal({ event, onClose, onSaved }: EditEventModalProps) {
  const [submitting, setSubmitting] = useState(false);

  async function save(input: EventFormInput) {
    setSubmitting(true);
    try {
      const saved = await updateEvent(event.id, { ...input, isDone: input.isDone ?? event.isDone });
      onSaved(saved);
      onClose();
      return null;
    } catch (err) {
      return updateEventErrorMessage(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title="Editar evento" onClose={onClose} busy={submitting}>
      <EventForm
        event={event}
        submitLabel="Guardar cambios"
        submittingLabel="Guardando…"
        onCancel={onClose}
        onSubmit={save}
      />
    </Modal>
  );
}
