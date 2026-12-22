"use client";

import { useEffect, useState, type ReactNode } from "react";
import { todayIso } from "../services/dates";
import {
  isPlanningGone,
  planningErrorMessage,
  planTask,
  reschedulePlanning,
  toPlanningDraft,
  toPlanningInput,
  type PlanningDraft,
  type TaskPlanning,
} from "../services/plannings";
import { listPendingTasks } from "../services/tasks";
import { Alert, Loading } from "./Feedback";
import { Modal } from "./Modal";
import { parseTaskKey, PlanningForm, taskOptionKey, type PlanningTaskOption } from "./PlanningForm";

/** The task the block is for, when it is already known (its detail, a calendar block). */
export type PlanningTask = { projectId: string; taskId: string; name: string };

type PlanTaskModalProps = {
  /** Without it the modal lists the pending tasks to choose from. */
  task?: PlanningTask;
  /** Block to move ("Mover"); requires `task`. Without it the modal adds a block. */
  planning?: TaskPlanning;
  /** Day and times to start from, e.g. the slot clicked on the calendar. */
  initial?: PlanningDraft;
  /** Task chosen in the list when the modal opens, e.g. the one dragged onto the calendar. */
  initialTaskKey?: string;
  /** Shown above the form: the "Evento / Tarea" switch of the agenda. */
  typePicker?: ReactNode;
  onClose: () => void;
  /** Called once the block is saved; the modal closes itself. */
  onSaved: () => void;
  /** The task or the block no longer exists (404): the lists behind must reload. */
  onGone?: () => void;
};

const defaultDraft = (): PlanningDraft => ({ date: todayIso(), startTime: "09:00", endTime: "10:00" });

/** "Planificar tarea" / "Mover bloque": adds a planning block to a task, or moves one. */
export function PlanTaskModal({
  task,
  planning,
  initial,
  initialTaskKey,
  typePicker,
  onClose,
  onSaved,
  onGone,
}: PlanTaskModalProps) {
  const [saving, setSaving] = useState(false);
  const [options, setOptions] = useState<PlanningTaskOption[] | null>(null);
  const [optionsError, setOptionsError] = useState(false);
  // Bumped when the chosen task turned out to be gone, to list the pending tasks again.
  const [optionsKey, setOptionsKey] = useState(0);
  const picksTask = !task;

  useEffect(() => {
    if (!picksTask) return;
    let current = true;
    listPendingTasks()
      .then((tasks) => {
        if (!current) return;
        setOptions(
          tasks.map((t) => ({
            key: taskOptionKey(t.projectId, t.id),
            label: `${t.name} · ${t.clientName} · ${t.projectName}`,
          })),
        );
      })
      .catch(() => {
        if (!current) return;
        setOptionsError(true);
        setOptions([]);
      });
    return () => {
      current = false;
    };
  }, [picksTask, optionsKey]);

  async function save(draft: PlanningDraft, taskKey: string) {
    const target = task ?? parseTaskKey(taskKey);
    setSaving(true);
    try {
      const input = toPlanningInput(draft);
      if (planning) await reschedulePlanning(target.projectId, target.taskId, planning.id, input);
      else await planTask(target.projectId, target.taskId, input);
      onSaved();
      onClose();
      return null;
    } catch (err) {
      if (isPlanningGone(err)) {
        onGone?.();
        if (picksTask) setOptionsKey((k) => k + 1);
      }
      return planningErrorMessage(
        err,
        planning ? "No pudimos mover el bloque. Probá de nuevo." : "No pudimos planificar la tarea. Probá de nuevo.",
      );
    } finally {
      setSaving(false);
    }
  }

  const start = planning ? toPlanningDraft(planning) : (initial ?? defaultDraft());

  return (
    <Modal title={planning ? "Mover bloque" : "Planificar tarea"} onClose={onClose} busy={saving}>
      {typePicker}
      {task && (
        <p className="text-small text-green">
          <span className="text-secondary">Tarea: </span>
          <span className="text-small-strong">{task.name}</span>
        </p>
      )}
      {optionsError && <Alert>No pudimos cargar tus tareas pendientes. Cerrá y probá de nuevo.</Alert>}
      {picksTask && options === null ? (
        // The form waits for the list so the task dragged onto the calendar is already selected.
        <Loading>Cargando tareas…</Loading>
      ) : (
        <PlanningForm
          initial={start}
          taskOptions={picksTask ? options : undefined}
          initialTaskKey={initialTaskKey}
          submitLabel={planning ? "Guardar cambios" : "Planificar"}
          submittingLabel={planning ? "Guardando…" : "Planificando…"}
          onCancel={onClose}
          onSubmit={save}
        />
      )}
    </Modal>
  );
}
