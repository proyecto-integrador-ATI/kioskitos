"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useLayoutEffect, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "../services/apiError";
import type { ClientSummary } from "../services/clients";
import {
  stageDetails,
  STATUS_LABELS,
  type Project,
  type ProjectStatus,
  type Stage,
  type StageInput,
} from "../services/projects";
import { Button, ButtonLink } from "./Button";
import { Checkbox } from "./Checkbox";
import { Alert } from "./Feedback";
import { DateInput, Field, Select, TextArea, TextInput } from "./Field";
import { StageDraftRow } from "./StageDraftRow";
import { StageModal } from "./StageModal";
import { TagSelector } from "./TagSelector";
import { SESSION_EXPIRED_MESSAGE } from "../services/session";

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} no puede superar los ${max} caracteres.`)
    .transform((v) => v || undefined);

/**
 * Form rules. Text fields are edited as strings and the schema turns them into the
 * payload the backend expects (trimmed, empty optional fields omitted).
 */
const projectFields = z.object({
  clientId: z.string().min(1, "Elegí un cliente."),
  name: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio.")
    .max(200, "El nombre no puede superar los 200 caracteres."),
  description: optionalText(2000, "La descripción"),
  objectives: optionalText(2000, "Los objetivos"),
  scope: optionalText(2000, "El alcance"),
  status: z.enum(Object.keys(STATUS_LABELS) as [ProjectStatus, ...ProjectStatus[]]),
  dueDate: z.string().transform((v) => v || undefined),
  hasStages: z.boolean(),
  // Each one is already validated by the stage dialog.
  stages: z.array(z.custom<StageInput>()),
  tags: z.array(z.string()),
});

/**
 * A new project with stages needs at least one. Editing does not ask for it: the stages are
 * hidden there (they are managed from the project page), and deleting the last stage leaves a
 * valid project that must stay editable.
 */
const projectSchema = (mode: "create" | "edit") =>
  mode === "edit"
    ? projectFields
    : projectFields.superRefine((data, ctx) => {
        if (data.hasStages && data.stages.length === 0) {
          ctx.addIssue({ code: "custom", path: ["stages"], message: "Agregá al menos una etapa." });
        }
      });

export type ProjectFormValues = z.input<typeof projectFields>;
export type ProjectFormData = z.output<typeof projectFields>;

export const emptyProjectForm = (clientId: string): ProjectFormValues => ({
  clientId,
  name: "",
  description: "",
  objectives: "",
  scope: "",
  status: "Planning",
  dueDate: "",
  hasStages: false,
  stages: [],
  tags: [],
});

export const toProjectFormValues = (project: Project): ProjectFormValues => ({
  clientId: project.clientId,
  name: project.name,
  description: project.description ?? "",
  objectives: project.objectives ?? "",
  scope: project.scope ?? "",
  status: project.status,
  dueDate: project.dueDate ?? "",
  hasStages: project.hasStages,
  stages: project.stages.map(toStageInput),
  tags: project.tags.map((t) => t.name),
});

const toStageInput = (stage: Stage): StageInput => ({
  stageName: stage.name,
  description: stage.description ?? undefined,
  status: stage.status,
  estimatedHours: stage.estimatedHours ?? undefined,
  dueDate: stage.dueDate ?? undefined,
  hasDeliverable: stage.hasDeliverable,
});

/** Stage dialog of the form: closed, adding a stage, or editing the stage at that position. */
type StageDialog = { kind: "closed" } | { kind: "adding" } | { kind: "editing"; index: number };

const ERROR_MESSAGES: Record<string, string> = {
  client_not_found: "El cliente no existe.",
  project_not_found: "El proyecto no existe.",
  invalid_data: "Revisá los datos del proyecto.",
  project_changed: "El proyecto cambió mientras lo editabas. Recargá para ver los últimos datos.",
};

function toErrorMessage(err: unknown, failureMessage: string) {
  if (!(err instanceof ApiError)) return failureMessage;
  const errorCode = err.problem?.errorCode;
  if (errorCode && ERROR_MESSAGES[errorCode]) return ERROR_MESSAGES[errorCode];
  if (err.status === 401) return SESSION_EXPIRED_MESSAGE;
  if (err.status === 400) return ERROR_MESSAGES.invalid_data;
  return failureMessage;
}

type TextField = "name" | "description" | "objectives" | "scope" | "dueDate";

type Props = {
  /** "edit" hides the stages, which are not edited there. */
  mode: "create" | "edit";
  defaultValues: ProjectFormValues;
  availableTags: string[];
  /** Clients to pick from; the client field is shown only when there are some. */
  clients?: ClientSummary[];
  submitLabel: string;
  submittingLabel: string;
  failureMessage: string;
  /** Saves the data; throwing keeps the form as typed and shows an error. */
  onSubmit: (data: ProjectFormData) => Promise<void>;
  cancelHref?: string;
};

export function ProjectForm({
  mode,
  defaultValues,
  availableTags,
  clients = [],
  submitLabel,
  submittingLabel,
  failureMessage,
  onSubmit,
  cancelHref,
}: Props) {
  const [stageDialog, setStageDialog] = useState<StageDialog>({ kind: "closed" });
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    control,
    setValue,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<ProjectFormValues, unknown, ProjectFormData>({
    resolver: zodResolver(projectSchema(mode)),
    defaultValues,
  });

  const hasStages = useWatch({ control, name: "hasStages" });
  const stages = useWatch({ control, name: "stages" });

  // With cacheComponents, Next hides the page with <Activity> instead of unmounting it.
  // Close the dialog when the page is hidden, so coming back starts clean.
  useLayoutEffect(() => () => setStageDialog({ kind: "closed" }), []);

  function setStages(next: StageInput[]) {
    // After a failed submit, revalidate so "Agregá al menos una etapa." goes away.
    setValue("stages", next, { shouldValidate: isSubmitted });
  }

  /** Keeps the stage in the form only; it is created together with the project. */
  function saveStage(stage: StageInput) {
    setStages(
      stageDialog.kind === "editing"
        ? stages.map((s, i) => (i === stageDialog.index ? stage : s))
        : [...stages, stage],
    );
    setStageDialog({ kind: "closed" });
  }

  // A type can appear only once per project; the stage being edited may keep its own.
  const unavailableStageNames = stages
    .filter((_, i) => stageDialog.kind !== "editing" || i !== stageDialog.index)
    .map((s) => s.stageName);

  async function submit(data: ProjectFormData) {
    setSubmitError(null);
    try {
      await onSubmit(data);
      // With cacheComponents Next.js keeps the page alive (hidden) after navigating away,
      // so a create form is reset; otherwise the next "Nuevo proyecto" would show this data.
      if (mode === "create") reset(defaultValues);
    } catch (err) {
      // The form keeps what the user typed so they can retry.
      setSubmitError(toErrorMessage(err, failureMessage));
    }
  }

  const fieldProps = (field: TextField) => ({
    id: field,
    "aria-invalid": !!errors[field],
    "aria-describedby": errors[field] ? `${field}-error` : undefined,
    ...register(field),
  });

  const fieldError = (field: TextField | "clientId") => ({
    error: errors[field]?.message,
    errorId: `${field}-error`,
  });

  return (
    <>
      <form onSubmit={handleSubmit(submit)} noValidate className="flex max-w-[720px] flex-col gap-4">
        <Field label="Nombre" htmlFor="name" {...fieldError("name")}>
          <TextInput {...fieldProps("name")} maxLength={200} placeholder="Ej.: Identidad visual" />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          {clients.length > 0 && (
            <Field label="Cliente" htmlFor="clientId" {...fieldError("clientId")}>
              <Select
                id="clientId"
                aria-invalid={!!errors.clientId}
                aria-describedby={errors.clientId ? "clientId-error" : undefined}
                {...register("clientId")}
              >
                <option value="">Elegí un cliente</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Entrega (opcional)" htmlFor="dueDate" {...fieldError("dueDate")}>
            <DateInput {...fieldProps("dueDate")} />
          </Field>
        </div>

        <Field label="Descripción (opcional)" htmlFor="description" {...fieldError("description")}>
          <TextArea {...fieldProps("description")} maxLength={2000} placeholder="De qué se trata el proyecto" />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Objetivos (opcional)" htmlFor="objectives" {...fieldError("objectives")}>
            <TextArea {...fieldProps("objectives")} maxLength={2000} placeholder="Qué se busca lograr" />
          </Field>
          <Field label="Alcance (opcional)" htmlFor="scope" {...fieldError("scope")}>
            <TextArea {...fieldProps("scope")} maxLength={2000} placeholder="Qué incluye" />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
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
          name="tags"
          render={({ field }) => (
            <TagSelector available={availableTags} value={field.value} onChange={field.onChange} />
          )}
        />

        {mode === "create" && (
          <>
            <Checkbox label="El proyecto tiene etapas" {...register("hasStages")} />

            {hasStages && (
              <section aria-labelledby="stages-title" className="flex flex-col gap-2">
                <h2 id="stages-title" className="sr-only">
                  Etapas
                </h2>
                {stages.length > 0 ? (
                  <ol className="flex flex-col gap-2">
                    {stages.map((stage, index) => (
                      <StageDraftRow
                        // Types are unique within the project, so the name identifies the stage.
                        key={stage.stageName.toLowerCase()}
                        position={index + 1}
                        name={stage.stageName}
                        meta={[STATUS_LABELS[stage.status], ...stageDetails(stage)].join(" · ")}
                        description={stage.description}
                        onEdit={() => setStageDialog({ kind: "editing", index })}
                        onRemove={() => setStages(stages.filter((_, i) => i !== index))}
                      />
                    ))}
                  </ol>
                ) : (
                  <p className="text-small text-secondary">Todavía no agregaste etapas.</p>
                )}
                <Button
                  variant="secondary"
                  icon="plus"
                  onClick={() => setStageDialog({ kind: "adding" })}
                  className="w-fit"
                >
                  Agregar etapa
                </Button>
                {errors.stages && <Alert>{errors.stages.message}</Alert>}
              </section>
            )}
          </>
        )}

        {submitError && <Alert>{submitError}</Alert>}

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? submittingLabel : submitLabel}
          </Button>
          {cancelHref && (
            <ButtonLink variant="ghost" href={cancelHref}>
              Cancelar
            </ButtonLink>
          )}
        </div>
      </form>

      {/* Outside the form: the dialog has its own form, and forms cannot be nested. */}
      {stageDialog.kind !== "closed" && (
        <StageModal
          stage={stageDialog.kind === "editing" ? stages[stageDialog.index] : undefined}
          unavailableStageNames={unavailableStageNames}
          onSave={saveStage}
          onClose={() => setStageDialog({ kind: "closed" })}
        />
      )}
    </>
  );
}
