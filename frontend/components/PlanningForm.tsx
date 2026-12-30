"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { PlanningDraft } from "../services/plannings";
import { Button } from "./Button";
import { Alert } from "./Feedback";
import { DateInput, Field, Select, TextInput } from "./Field";
import { ModalActions } from "./Modal";

const planningSchema = z
  .object({
    taskKey: z.string(),
    date: z.string().min(1, "Elegí la fecha."),
    startTime: z.string(),
    endTime: z.string(),
  })
  .superRefine((data, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (data.startTime && !data.endTime) issue("endTime", "Elegí la hora de fin, o borrá la de inicio para todo el día.");
    if (!data.startTime && data.endTime) issue("startTime", "Elegí la hora de inicio, o borrá la de fin para todo el día.");
    // Both are "HH:mm", so comparing the strings compares the times.
    if (data.startTime && data.endTime && data.endTime <= data.startTime) {
      issue("endTime", "La hora de fin tiene que ser posterior a la de inicio.");
    }
  });

type FormValues = z.infer<typeof planningSchema>;

/** A task the user can pick, keyed as "projectId:taskId". */
export type PlanningTaskOption = { key: string; label: string };

export const taskOptionKey = (projectId: string, taskId: string) => `${projectId}:${taskId}`;

/** "projectId:taskId" back to its parts. */
export function parseTaskKey(key: string): { projectId: string; taskId: string } {
  const [projectId, taskId] = key.split(":");
  return { projectId, taskId };
}

type PlanningFormProps = {
  initial: PlanningDraft;
  /**
   * Pending tasks to choose from, when the block is not for a given task yet ("Agregar" in the
   * agenda). Null while they load; omitted to hide the task select.
   */
  taskOptions?: PlanningTaskOption[] | null;
  /** Task chosen when the form opens, e.g. the one dragged onto the calendar. */
  initialTaskKey?: string;
  submitLabel?: string;
  submittingLabel?: string;
  onCancel: () => void;
  /** Saves the block. Returns an error message to show, or null when it worked. */
  onSubmit: (draft: PlanningDraft, taskKey: string) => Promise<string | null>;
};

/**
 * Day and, optionally, times of a planning block. Without times the block takes the whole day.
 * On a failed save the form keeps what the user typed so they can fix it and retry.
 */
export function PlanningForm({
  initial,
  taskOptions,
  initialTaskKey = "",
  submitLabel = "Planificar",
  submittingLabel = "Planificando…",
  onCancel,
  onSubmit,
}: PlanningFormProps) {
  const prefix = useId();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const picksTask = taskOptions !== undefined;
  const schema = picksTask
    ? planningSchema.refine((data) => data.taskKey !== "", { path: ["taskKey"], message: "Elegí una tarea." })
    : planningSchema;
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { taskKey: initialTaskKey, ...initial },
  });

  async function submit({ taskKey, ...draft }: FormValues) {
    setSubmitError(null);
    setSubmitError(await onSubmit(draft, taskKey));
  }

  type FieldName = keyof FormValues;
  const id = (field: string) => `${prefix}-${field}`;
  const fieldProps = (field: FieldName) => ({
    id: id(field),
    "aria-invalid": !!errors[field],
    "aria-describedby": errors[field] ? id(`${field}-error`) : undefined,
    ...register(field),
  });
  const fieldError = (field: FieldName) => ({
    htmlFor: id(field),
    error: errors[field]?.message,
    errorId: id(`${field}-error`),
  });

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-4">
      {picksTask && (
        <Field label="Tarea" {...fieldError("taskKey")}>
          <Select {...fieldProps("taskKey")} disabled={taskOptions === null}>
            <option value="">
              {taskOptions === null
                ? "Cargando tareas…"
                : taskOptions.length === 0
                  ? "No tenés tareas pendientes"
                  : "Elegí una tarea"}
            </option>
            {taskOptions?.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      )}

      <Field label="Fecha" {...fieldError("date")}>
        <DateInput {...fieldProps("date")} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Hora de inicio (opcional)" {...fieldError("startTime")}>
          <TextInput {...fieldProps("startTime")} type="time" />
        </Field>
        <Field label="Hora de fin (opcional)" {...fieldError("endTime")}>
          <TextInput {...fieldProps("endTime")} type="time" />
        </Field>
      </div>
      <p className="-mt-2 text-caption text-secondary">
        Sin horas, la tarea queda planificada para todo el día. Planificar no cambia su estado ni su fecha de entrega, y no se
        agrega a Google Calendar.
      </p>

      {submitError && <Alert>{submitError}</Alert>}

      <ModalActions>
        <Button variant="ghost" onClick={onCancel} disabled={isSubmitting}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? submittingLabel : submitLabel}
        </Button>
      </ModalActions>
    </form>
  );
}
