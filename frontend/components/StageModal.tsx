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
import { Button } from "./Button";
import { Checkbox } from "./Checkbox";
import { Alert } from "./Feedback";
import { DateInput, Field, Select, TextArea, TextInput } from "./Field";
import { Modal, ModalActions } from "./Modal";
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
      <p id={field(`${name}-error`)} className="text-caption text-red-strong">
        {errors[name]?.message}
      </p>
    );

  return (
    <Modal title={title} onClose={close} busy={isSubmitting}>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
        <div className="flex flex-col gap-4">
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

          <Field
            label="Descripción (opcional)"
            htmlFor={field("description")}
            error={errors.description?.message}
            errorId={field("description-error")}
          >
            <TextArea
              id={field("description")}
              maxLength={STAGE_DESCRIPTION_MAX_LENGTH}
              placeholder="Qué incluye esta etapa"
              {...describedBy("description")}
              {...register("description")}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Estado" htmlFor={field("status")}>
              <Select id={field("status")} {...register("status")}>
                {Object.entries(STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label="Horas estimadas (opcional)"
              htmlFor={field("estimatedHours")}
              error={errors.estimatedHours?.message}
              errorId={field("estimatedHours-error")}
            >
              <TextInput
                id={field("estimatedHours")}
                inputMode="decimal"
                placeholder="Ej.: 12,5"
                {...describedBy("estimatedHours")}
                {...register("estimatedHours")}
              />
            </Field>
          </div>

          <Field label="Entrega (opcional)" htmlFor={field("dueDate")}>
            <DateInput id={field("dueDate")} {...register("dueDate")} />
          </Field>

          <Checkbox label="Tiene entregable para el cliente" {...register("hasDeliverable")} />
        </div>

        {submitError && <Alert>{submitError}</Alert>}

        <ModalActions>
          <Button variant="ghost" onClick={close} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Guardando…" : editing ? "Guardar cambios" : "Agregar etapa"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
