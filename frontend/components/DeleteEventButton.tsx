"use client";

import { useState } from "react";
import { deleteEvent, deleteEventErrorMessage } from "../services/events";
import { Button } from "./Button";
import { ConfirmDeleteModal } from "./Modal";

type Props = {
  eventId: string;
  eventTitle: string;
  /** Whether the event is in Google Calendar, so the dialog says it is deleted there too. */
  inGoogle: boolean;
  onDeleted: () => void;
};

/** "Eliminar evento" of the event detail, with its confirmation. */
export function DeleteEventButton({ eventId, eventTitle, inGoogle, onDeleted }: Props) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (deleting) return;
    setOpen(false);
    setError(null);
  }

  async function confirm() {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteEvent(eventId);
      setOpen(false);
      onDeleted();
    } catch (err) {
      setError(deleteEventErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Eliminar evento
      </Button>

      {open && (
        <ConfirmDeleteModal
          title={`¿Eliminar el evento «${eventTitle}»?`}
          description={
            inGoogle
              ? "Se eliminará también de tu Google Calendar. Esta acción no se puede deshacer."
              : "Esta acción no se puede deshacer."
          }
          busy={deleting}
          error={error}
          onConfirm={confirm}
          onClose={close}
        />
      )}
    </>
  );
}
