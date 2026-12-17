"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import { ApiError } from "../services/apiError";
import { setNotice } from "../services/notice";
import { deleteStage, type Stage } from "../services/projects";
import { Button } from "./Button";
import { ConfirmDeleteModal } from "./Modal";
import { SESSION_EXPIRED_MESSAGE } from "../services/session";

type Props = { projectId: string; stage: Pick<Stage, "id" | "name" | "taskCount"> };

const DELETE_STAGE_ERRORS: Record<string, string> = {
  project_not_found: "El proyecto ya no existe.",
  stage_not_found: "Esta etapa ya no existe.",
  generic_stage: "Esta etapa no se puede eliminar.",
};

const DELETE_STAGE_GENERIC_ERROR = "No pudimos eliminar la etapa. Probá de nuevo.";

function errorMessage(err: unknown) {
  if (!(err instanceof ApiError)) return DELETE_STAGE_GENERIC_ERROR;
  const errorCode = err.problem?.errorCode;
  if (errorCode && DELETE_STAGE_ERRORS[errorCode]) return DELETE_STAGE_ERRORS[errorCode];
  if (err.status === 401) return SESSION_EXPIRED_MESSAGE;
  return DELETE_STAGE_GENERIC_ERROR;
}

/** Tells the user how many tasks go with the stage before they confirm. */
function consequences(taskCount: number) {
  const tasks =
    taskCount === 0
      ? "La etapa no tiene tareas."
      : taskCount === 1
        ? "Se eliminará también su tarea."
        : `Se eliminarán también sus ${taskCount} tareas.`;
  return `${tasks} Esta acción no se puede deshacer.`;
}

/** "Eliminar etapa" of the stage page, with its confirmation. Goes back to the project when done. */
export function DeleteStageButton({ projectId, stage }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // cacheComponents hides the page instead of unmounting it: close the dialog when leaving.
  useLayoutEffect(
    () => () => {
      setOpen(false);
      setError(null);
    },
    [],
  );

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
      await deleteStage(projectId, stage.id);
      setNotice(`Eliminamos la etapa «${stage.name}».`);
      setOpen(false);
      // replace, so going back does not return to the deleted stage. The project page reloads
      // its stages when it is shown again, so the deleted one is no longer listed.
      router.replace(`/projects/${projectId}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        Eliminar etapa
      </Button>

      {open && (
        <ConfirmDeleteModal
          title={`¿Eliminar la etapa «${stage.name}»?`}
          description={consequences(stage.taskCount)}
          busy={deleting}
          error={error}
          onConfirm={confirm}
          onClose={close}
        />
      )}
    </>
  );
}
