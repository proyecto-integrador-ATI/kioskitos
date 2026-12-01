"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useId, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import {
  listStageNames,
  STAGE_DESCRIPTION_MAX_LENGTH,
  STAGE_ESTIMATED_HOURS_MAX,
  STAGE_NAME_MAX_LENGTH,
  STATUS_LABELS,
  type ProjectStatus,
  type StageInput,
} from "../services/projects";
import { StageNamePicker } from "./StageNamePicker";

const HOURS_MESSAGE = "Las horas estimadas deben ser un número entre 0 y 999999,99.";

/**
 * Form rules. Fields are edited as strings and the schema turns them into the payload
 * the backend expects (trimmed, empty optional fields omitted, hours as a number).
 */
const stageSchema = z.object({
  stageName: z
    .string()
    .trim()
    .min(1, "Elegí o creá un tipo de etapa.")
    .max(STAGE_NAME_MAX_LENGTH, `El tipo no puede superar los ${STAGE_NAME_MAX_LENGTH} caracteres.`),
  description: z
    .string()
    .trim()
    .max(
      STAGE_DESCRIPTION_MAX_LENGTH,
      `La descripción no puede superar los ${STAGE_DESCRIPTION_MAX_LENGTH} caracteres.`,
    )
    .transform((v) => v || undefined),
  status: z.enum(Object.keys(STATUS_LABELS) as [ProjectStatus, ...ProjectStatus[]]),
  estimatedHours: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (!v) return undefined;
      const hours = Number(v.replace(",", "."));
      if (!Number.isFinite(hours) || hours < 0 || hours > STAGE_ESTIMATED_HOURS_MAX) {
        ctx.addIssue({ code: "custom", message: HOURS_MESSAGE });
        return z.NEVER;
      }
      // The backend stores two decimals.
      return Math.round(hours * 100) / 100;
    }),
  dueDate: z.string().transform((v) => v || undefined),
  hasDeliverable: z.boolean(),
});

type FormInput = z.input<typeof stageSchema>;
type FormOutput = z.output<typeof stageSchema>;

const DEFAULT_VALUES: FormInput = {
  stageName: "",
  description: "",
  status: "Planning",
  estimatedHours: "",
  dueDate: "",
  hasDeliverable: false,
};

const GENERIC_ERROR = "No pudimos guardar la etapa. Probá de nuevo.";

/** Turns a stage back into the strings the form edits. */
function toFormValues(stage: StageInput): FormInput {
  return {
    stageName: stage.stageName,
    description: stage.description ?? "",
    status: stage.status,
    estimatedHours: stage.estimatedHours === undefined ? "" : String(stage.estimatedHours).replace(".", ","),
    dueDate: stage.dueDate ?? "",
    hasDeliverable: stage.hasDeliverable,
  };
}

const inputClass = "rounded-[10px] border border-green bg-white px-3 py-2 text-small";
const labelClass = "text-small font-medium text-green";

type StageModalProps = {
  /** Stage being edited, to fill the form with it. Omitted to add a new stage. */
  stage?: StageInput;
  /** Stage types the project already has; they cannot be picked again. */
  unavailableStageNames: string[];
  /**
   * Saves the stage: through the API in an existing project, or only in the form of a new one.
   * Resolves with an error message to show it and keep the dialog open with the data;
   * otherwise the parent closes the dialog.
   */
  onSave: (stage: StageInput) => Promise<string | void> | string | void;
  onClose: () => void;
};

/** Dialog with all the fields of a stage, to add one or edit it. It does not call the API itself. */
export function StageModal({ stage, unavailableStageNames, onSave, onClose }: StageModalProps) {
  const editing = stage !== undefined;
  const title = editing ? "Editar etapa" : "Agregar etapa";
  const id = useId();
  const field = (name: string) => `${id}-${name}`;
  const [availableStageNames, setAvailableStageNames] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(stageSchema),
    // The parent mounts the dialog on each opening, so these are read fresh every time.
    defaultValues: stage ? toFormValues(stage) : DEFAULT_VALUES,
  });

  useEffect(() => {
    // Loaded on every opening so types created by previous stages show up.
    // Without them the user can still create a new type.
    listStageNames()
      .then((names) => setAvailableStageNames(names.map((n) => n.name)))
      .catch(() => setAvailableStageNames([]));
  }, []);

  function close() {
    if (isSubmitting) return;
    onClose();
  }

  async function onSubmit(data: FormOutput) {
    setSubmitError(null);
    // On an error the form keeps what the user typed so they can retry.
    try {
      const error = await onSave(data);
      if (error) setSubmitError(error);
    } catch {
      setSubmitError(GENERIC_ERROR);
    }
  }

  const describedBy = (name: keyof FormInput) =>
    errors[name] ? { "aria-invalid": true, "aria-describedby": field(`${name}-error`) } : {};

  const fieldError = (name: keyof FormInput) =>
    errors[name] && (
      <p id={field(`${name}-error`)} className="text-small text-red">
        {errors[name]?.message}
      </p>
    );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-6"
      onKeyDown={(e) => e.key === "Escape" && close()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={field("title")}
        className="w-full max-w-lg rounded-[20px] border border-green bg-cream p-6 text-green"
      >
        <h2 id={field("title")} className="text-normal font-bold">
          {title}
        </h2>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Controller
              control={control}
              name="stageName"
              render={({ field: { value, onChange } }) => (
                <StageNamePicker
                  autoFocus
                  available={availableStageNames}
                  unavailable={unavailableStageNames}
                  value={value}
                  onChange={onChange}
                  errorId={errors.stageName ? field("stageName-error") : undefined}
                />
              )}
            />
            {fieldError("stageName")}
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={field("description")} className={labelClass}>
              Descripción
            </label>
            <textarea
              id={field("description")}
              rows={3}
              maxLength={STAGE_DESCRIPTION_MAX_LENGTH}
              className={inputClass}
              {...describedBy("description")}
              {...register("description")}
            />
            {fieldError("description")}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={field("status")} className={labelClass}>
                Estado
              </label>
              <select id={field("status")} className={inputClass} {...register("status")}>
                {Object.entries(STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={field("estimatedHours")} className={labelClass}>
                Horas estimadas
              </label>
              <input
                id={field("estimatedHours")}
                inputMode="decimal"
                placeholder="Ej.: 12,5"
                className={inputClass}
                {...describedBy("estimatedHours")}
                {...register("estimatedHours")}
              />
              {fieldError("estimatedHours")}
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor={field("dueDate")} className={labelClass}>
                Fecha de entrega
              </label>
              <input id={field("dueDate")} type="date" className={inputClass} {...register("dueDate")} />
            </div>

            <label className="flex items-center gap-2 self-end pb-2 text-small text-green">
              <input type="checkbox" {...register("hasDeliverable")} />
              Tiene entregable para el cliente
            </label>
          </div>

          {submitError && (
            <p role="alert" className="rounded-[10px] border border-red bg-white p-3 text-small text-red">
              {submitError}
            </p>
          )}

          <div className="mt-2 flex justify-end gap-3">
            <button
              type="button"
              onClick={close}
              disabled={isSubmitting}
              className="rounded-full border border-green px-4 py-2 text-small font-medium text-green hover:bg-white disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-full bg-green px-4 py-2 text-small font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {isSubmitting ? "Guardando…" : editing ? "Guardar cambios" : "Agregar etapa"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
