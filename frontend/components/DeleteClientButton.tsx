"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError } from "../services/apiError";
import { deleteClient } from "../services/clients";
import { setNotice } from "../services/notice";
import { Button } from "./Button";
import { ConfirmDeleteModal } from "./Modal";
import { SESSION_EXPIRED_MESSAGE } from "../services/session";

type Props = { clientId: string; clientName: string };

function errorMessage(err: unknown) {
  if (err instanceof ApiError && err.status === 409) {
    return "No podés eliminar este cliente porque tiene proyectos asociados.";
  }
  if (err instanceof ApiError && err.status === 404) {
    return "Este cliente ya no existe.";
  }
  if (err instanceof ApiError && err.status === 401) {
    return SESSION_EXPIRED_MESSAGE;
  }
  return "No pudimos eliminar el cliente. Probá de nuevo.";
}

/** "Eliminar" of the client page, with its confirmation (Figma "Cliente · Eliminar"). */
export function DeleteClientButton({ clientId, clientName }: Props) {
  const router = useRouter();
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
      await deleteClient(clientId);
      setNotice(`Eliminamos a ${clientName}.`);
      setOpen(false);
      // replace, so going back does not return to the deleted client.
      router.replace("/clients");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        Eliminar
      </Button>

      {open && (
        <ConfirmDeleteModal
          title={`¿Eliminar a ${clientName}?`}
          description="Se eliminarán también sus personas de contacto. Esta acción no se puede deshacer."
          busy={deleting}
          error={error}
          onConfirm={confirm}
          onClose={close}
        />
      )}
    </>
  );
}
