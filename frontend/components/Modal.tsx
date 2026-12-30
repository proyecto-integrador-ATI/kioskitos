"use client";

import { useId, type ReactNode } from "react";
import { Button } from "./Button";
import { Alert } from "./Feedback";
import { Icon } from "./Icon";

type ModalProps = {
  title: ReactNode;
  /** Closes the dialog (close icon, Escape). Ignored while `busy`. */
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
};

/**
 * Base of the Figma modals (NewTaskModal, StageModal, ConfirmDeleteModal): a 520 px card
 * over the "Fondo del modal", with the title and a close icon.
 */
export function Modal({ title, onClose, busy = false, children }: ModalProps) {
  const titleId = useId();

  function close() {
    if (!busy) onClose();
  }

  return (
    <div
      // items-start + my-auto: centered when it fits, scrollable from the top when it does not.
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-6"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        // A modal opened from another one (e.g. "Quitar" in a summary) closes alone.
        e.stopPropagation();
        close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="my-auto flex w-full max-w-[520px] flex-col gap-6 rounded-[10px] bg-cream p-6 text-green"
      >
        <div className="flex items-center gap-3">
          <h2 id={titleId} className="min-w-0 flex-1 text-special-header">
            {title}
          </h2>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            aria-label="Cerrar"
            className="rounded-md p-0.5 hover:bg-selected disabled:opacity-40"
          >
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Buttons row at the bottom of a modal, aligned to the right. */
export function ModalActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap justify-end gap-2">{children}</div>;
}

type ConfirmDeleteModalProps = {
  title: string;
  description: string;
  confirmLabel?: string;
  busyLabel?: string;
  busy?: boolean;
  /** Shown above the buttons when the deletion failed. */
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
};

/** Figma "ConfirmDeleteModal": confirmation before deleting. */
export function ConfirmDeleteModal({
  title,
  description,
  confirmLabel = "Sí, eliminar",
  busyLabel = "Eliminando…",
  busy = false,
  error,
  onConfirm,
  onClose,
}: ConfirmDeleteModalProps) {
  return (
    <Modal title={title} onClose={onClose} busy={busy}>
      <div className="flex flex-col gap-4">
        <p className="text-small text-secondary">{description}</p>
        {error && <Alert>{error}</Alert>}
      </div>
      <ModalActions>
        <Button variant="ghost" onClick={onClose} disabled={busy} autoFocus>
          Cancelar
        </Button>
        <Button onClick={onConfirm} disabled={busy}>
          {busy ? busyLabel : confirmLabel}
        </Button>
      </ModalActions>
    </Modal>
  );
}
