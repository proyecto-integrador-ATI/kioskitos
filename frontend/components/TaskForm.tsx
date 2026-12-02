"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { STATUS_LABELS, type ProjectStatus, type Stage } from "../services/projects";
import type { ProjectTask } from "../services/tasks";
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

const inputClass = "rounded-md border border-slate-300 px-2 py-1";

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
    className: inputClass,
    ...register(field),
  });

  const fieldError = (field: FieldName) =>
    errors[field] && (
      <p id={`${field}-error`} className="text-sm text-red-700">
        {errors[field]?.message}
      </p>
    );

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="mt-6 flex flex-col gap-4">
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor="name">Nombre *</label>
        <input {...fieldProps("name")} maxLength={200} />
        {fieldError("name")}
      </div>

      {hasStages && (
        <div className="flex flex-col gap-1 text-sm">
          <label htmlFor="stageId">Etapa *</label>
          <select {...fieldProps("stageId")}>
            <option value="">Elegí una etapa</option>
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {fieldError("stageId")}
        </div>
      )}

      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor="description">Descripción</label>
        <textarea {...fieldProps("description")} maxLength={2000} />
        {fieldError("description")}
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor="status">Estado</label>
        <select id="status" {...register("status")} className={inputClass}>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor="estimatedHours">Horas estimadas</label>
        <input {...fieldProps("estimatedHours")} type="number" min={0} max={MAX_HOURS} step={0.25} />
        {fieldError("estimatedHours")}
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor="dueDate">Fecha de entrega</label>
        <input {...fieldProps("dueDate")} type="date" />
        {fieldError("dueDate")}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" {...register("hasDeliverable")} />
        La tarea tiene entregable
      </label>

      <Controller
        control={control}
        name="tags"
        render={({ field }) => (
          <TagSelector available={availableTags} value={field.value} onChange={field.onChange} />
        )}
      />

      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor="comments">Comentarios</label>
        <textarea {...fieldProps("comments")} maxLength={2000} />
        {fieldError("comments")}
      </div>

      {submitError && (
        <p role="alert" className="text-sm text-red-700">
          {submitError}
        </p>
      )}

      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-fit rounded-md bg-slate-900 px-4 py-2 text-sm text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {isSubmitting ? submittingLabel : submitLabel}
        </button>
        <Link href={cancelHref} className="text-sm text-slate-600 hover:underline">
          Cancelar
        </Link>
      </div>
    </form>
  );
}