"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { STATUS_LABELS, type ProjectStatus, type Stage } from "../services/projects";
import { PRIORITIES, type ProjectTask, type TaskPriority } from "../services/tasks";
import { Button, ButtonLink } from "./Button";
import { Checkbox } from "./Checkbox";
import { Alert } from "./Feedback";
import { DateInput, Field, Select, TextArea, TextInput } from "./Field";
import { PriorityPicker } from "./PriorityPicker";
import { TagSelector } from "./TagSelector";

const MAX_HOURS = 9999.99;

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} no puede superar los ${max} caracteres.`)
    .transform((v) => v || undefined);

const taskSchema = (hasStages: boolean) =>
  z
    .object({
      name: z
        .string()
        .trim()
        .min(1, "El nombre es obligatorio.")
        .max(200, "El nombre no puede superar los 200 caracteres."),
      stageId: z.string(),
      description: optionalText(2000, "La descripción"),
      status: z.enum(Object.keys(STATUS_LABELS) as [ProjectStatus, ...ProjectStatus[]]),
      priority: z.enum(PRIORITIES as [TaskPriority, ...TaskPriority[]]),
      estimatedHours: z
        .string()
        .trim()
        .refine(
          (v) => v === "" || (Number(v) >= 0 && Number(v) <= MAX_HOURS),
          "Ingresá un número de horas entre 0 y 9999,99.",
        )
        .transform((v) => (v === "" ? undefined : Number(v))),
      dueDate: z.string().transform((v) => v || undefined),
      hasDeliverable: z.boolean(),
      tags: z.array(z.string()),
      comments: optionalText(2000, "Los comentarios"),
    })
    .superRefine((data, ctx) => {
      if (hasStages && !data.stageId) {
        ctx.addIssue({ code: "custom", path: ["stageId"], message: "Elegí una etapa." });
      }
    });

export type TaskFormInput = z.input<ReturnType<typeof taskSchema>>;
type FormInput = TaskFormInput;
export type TaskFormOutput = z.output<ReturnType<typeof taskSchema>>;

/** Current data of a task, as the form fields expect it, to edit it. */
export function toTaskFormValues(task: ProjectTask): TaskFormInput {
  return {
    name: task.name,
    stageId: task.stageId ?? "",
    description: task.description ?? "",
    status: task.status,
    priority: task.priority,
    estimatedHours: task.estimatedHours === null ? "" : String(task.estimatedHours),
    dueDate: task.dueDate ?? "",
    hasDeliverable: task.hasDeliverable,
    tags: task.tags.map((t) => t.name),
    comments: task.comments ?? "",
  };
}
type FieldName = "name" | "stageId" | "description" | "estimatedHours" | "dueDate" | "comments";

type TaskFormProps = {
  /** Named stages of the project; empty for projects without stages. */
  stages: Stage[];
  /** Names of the user's existing tags. */
  availableTags: string[];
  defaultStageId?: string;
  /** Data to start from when editing; a blank form otherwise. */
  initialValues?: TaskFormInput;
  submitLabel: string;
  submittingLabel: string;
  cancelHref: string;
  /** Saves the task. Returns an error message to show, or null when it worked. */
  onSubmit: (data: TaskFormOutput) => Promise<string | null>;
};

/** Task form shared by create and edit. */
export function TaskForm({
  stages,
  availableTags,
  defaultStageId,
  initialValues,
  submitLabel,
  submittingLabel,
  cancelHref,
  onSubmit,
}: TaskFormProps) {
  const hasStages = stages.length > 0;
  const defaultValues: FormInput = initialValues ?? {
    name: "",
    stageId: defaultStageId ?? "",
    description: "",
    status: "Planning",
    priority: "Medium",
    estimatedHours: "",
    dueDate: "",
    hasDeliverable: false,
    tags: [],
    comments: "",
  };

  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, TaskFormOutput>({
    resolver: zodResolver(taskSchema(hasStages)),
    defaultValues,
  });

  async function submit(data: TaskFormOutput) {
    setSubmitError(null);
    const error = await onSubmit(data);
    if (error) {
      // The form keeps what the user typed so they can retry.
      setSubmitError(error);
      return;
    }
    // With cacheComponents the page stays alive (hidden) after navigating away, so the
    // next "Nueva tarea" would otherwise show this task's data.
    reset(defaultValues);
  }

  const fieldProps = (field: FieldName) => ({
    id: field,
    "aria-invalid": !!errors[field],
    "aria-describedby": errors[field] ? `${field}-error` : undefined,
    ...register(field),
  });

  const fieldError = (field: FieldName) => ({ error: errors[field]?.message, errorId: `${field}-error` });

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="flex max-w-[720px] flex-col gap-4">
      <Field label="Nombre" htmlFor="name" {...fieldError("name")}>
        <TextInput {...fieldProps("name")} maxLength={200} placeholder="Ej.: Bocetar logotipo" />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        {hasStages && (
          <Field label="Etapa" htmlFor="stageId" {...fieldError("stageId")}>
            <Select {...fieldProps("stageId")}>
              <option value="">Elegí una etapa</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Estado" htmlFor="status">
          <Select id="status" {...register("status")}>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Controller
        control={control}
        name="priority"
        render={({ field }) => <PriorityPicker value={field.value} onChange={field.onChange} />}
      />

      <Field label="Descripción (opcional)" htmlFor="description" {...fieldError("description")}>
        <TextArea {...fieldProps("description")} maxLength={2000} placeholder="Qué hay que hacer" />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Horas estimadas (opcional)" htmlFor="estimatedHours" {...fieldError("estimatedHours")}>
          <TextInput {...fieldProps("estimatedHours")} type="number" min={0} max={MAX_HOURS} step={0.25} placeholder="Ej.: 6" />
        </Field>
        <Field label="Entrega (opcional)" htmlFor="dueDate" {...fieldError("dueDate")}>
          <DateInput {...fieldProps("dueDate")} />
        </Field>
      </div>

      <Checkbox label="La tarea tiene entregable" {...register("hasDeliverable")} />

      <Controller
        control={control}
        name="tags"
        render={({ field }) => (
          <TagSelector available={availableTags} value={field.value} onChange={field.onChange} />
        )}
      />

      <Field label="Comentarios (opcional)" htmlFor="comments" {...fieldError("comments")}>
        <TextArea {...fieldProps("comments")} maxLength={2000} />
      </Field>

      {submitError && <Alert>{submitError}</Alert>}

      <div className="flex flex-wrap items-center gap-2 pt-2">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? submittingLabel : submitLabel}
        </Button>
        <ButtonLink variant="ghost" href={cancelHref}>
          Cancelar
        </ButtonLink>
      </div>
    </form>
  );
}
