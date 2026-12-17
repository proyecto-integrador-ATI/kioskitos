"use client";

import { useState } from "react";
import { ApiError } from "../services/apiError";
import { deleteTask } from "../services/tasks";
import { Button } from "./Button";
import { ConfirmDeleteModal } from "./Modal";
import { SESSION_EXPIRED_MESSAGE } from "../services/session";

type Props = {
  projectId: string;
  taskId: string;
  taskName: string;
  onDeleted: () => void;
};

function errorMessage(err: unknown) {
  if (err instanceof ApiError && err.status === 404) {
    return "Esta tarea ya no existe.";
  }
  if (err instanceof ApiError && err.status === 401) {
    return SESSION_EXPIRED_MESSAGE;
  }
  return "No pudimos eliminar la tarea. Probá de nuevo.";
}

/** "Eliminar tarea" of the task detail, with its confirmation. */
export function DeleteTaskButton({ projectId, taskId, taskName, onDeleted }: Props) {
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
      await deleteTask(projectId, taskId);
      setOpen(false);
      onDeleted();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Eliminar tarea
      </Button>

      {open && (
        // The dialog already handles Escape; stop it here so the task panel around it does not close too.
        <div className="contents" onKeyDown={(e) => e.key === "Escape" && e.stopPropagation()}>
          <ConfirmDeleteModal
            title={`¿Eliminar la tarea «${taskName}»?`}
            description="Se quitarán también sus etiquetas. Sus eventos no se eliminan: quedan sin tarea. Esta acción no se puede deshacer."
            busy={deleting}
            error={error}
            onConfirm={confirm}
            onClose={close}
          />
        </div>
      )}
    </>
  );
}
