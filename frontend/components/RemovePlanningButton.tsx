"use client";

import { useState } from "react";
import { isPlanningGone, planningErrorMessage, removePlanning } from "../services/plannings";
import { Button, type ButtonStyle } from "./Button";
import { ConfirmDeleteModal } from "./Modal";

type RemovePlanningButtonProps = {
  projectId: string;
  taskId: string;
  planningId: string;
  /** "Quitar el bloque del 22 dic", so a list of blocks has distinct buttons. */
  ariaLabel?: string;
  variant?: ButtonStyle;
  /** Called once the block is removed; when it was already gone, after the user closes that message. */
  onRemoved: () => void;
};

/** "Quitar" a planning block, with its confirmation. The task itself does not change. */
export function RemovePlanningButton({
  projectId,
  taskId,
  planningId,
  ariaLabel,
  variant = "ghost",
  onRemoved,
}: RemovePlanningButtonProps) {
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);

  function close() {
    if (removing) return;
    setOpen(false);
    setError(null);
    // Reported only now: reloading unmounts this button, and the message with it.
    if (gone) onRemoved();
  }

  async function confirm() {
    if (removing) return;
    setRemoving(true);
    setError(null);
    try {
      await removePlanning(projectId, taskId, planningId);
      setOpen(false);
      onRemoved();
    } catch (err) {
      setError(planningErrorMessage(err, "No pudimos quitar el bloque. Probá de nuevo."));
      setGone(isPlanningGone(err));
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)} aria-label={ariaLabel}>
        Quitar
      </Button>
      {open && (
        <ConfirmDeleteModal
          title="¿Quitar este bloque?"
          description="Se quita de tu planificación. La tarea no cambia: conserva su estado y su fecha de entrega."
          confirmLabel="Sí, quitar"
          busyLabel="Quitando…"
          busy={removing}
          error={error}
          onConfirm={confirm}
          onClose={close}
        />
      )}
    </>
  );
}
