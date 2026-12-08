"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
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
 *
 * A native <dialog> opened with showModal(), so the browser keeps keyboard focus inside it and
 * makes the rest of the page inert; `aria-modal` alone does neither.
 */
export function Modal({ title, onClose, busy = false, children }: ModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    // Removing an open dialog from the DOM does not return focus to the opener, so do it here.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  function close() {
    if (!busy) onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      // Escape fires "cancel"; the parent decides when to unmount, so the browser must not close it.
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="m-auto w-[calc(100%-3rem)] max-w-[520px] rounded-[10px] bg-cream p-6 text-green backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-6">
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
    </dialog>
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
