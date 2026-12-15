"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useId, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { getProject, type Stage } from "../services/projects";
import { createTask, createTaskErrorMessage, PRIORITIES, type ProjectTask, type TaskPriority } from "../services/tasks";
import { Button, ButtonLink } from "./Button";
import { Alert } from "./Feedback";
import { DateInput, Field, Select, TextInput } from "./Field";
import { Modal, ModalActions } from "./Modal";
import { PriorityPicker } from "./PriorityPicker";

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio.")
    .max(200, "El nombre no puede superar los 200 caracteres."),
  projectId: z.string().min(1, "Elegí un proyecto."),
  stageId: z.string(),
  dueDate: z.string().transform((v) => v || undefined),
  priority: z.enum(PRIORITIES as [TaskPriority, ...TaskPriority[]]),
});

type FormInput = z.input<typeof schema>;
type FormOutput = z.output<typeof schema>;

export type ProjectOption = { id: string; name: string; clientName?: string };

const projectLabel = (p: ProjectOption) => (p.clientName ? `${p.name} · ${p.clientName}` : p.name);

/** Named stages of the chosen project; null while they load. */
type StagesState = { projectId: string; stages: Stage[] | null };

type NewTaskModalProps = {
  /** Projects to choose from. With a single one the project is fixed. */
  projects: ProjectOption[];
  defaultProjectId?: string;
  defaultStageId?: string;
  /** Stages of the fixed project, when the caller already has them. */
  stages?: Stage[];
  onCreated: (task: ProjectTask) => void;
  onClose: () => void;
};

/** Figma "NewTaskModal": quick creation; "Agregar más detalles" opens the full form. */
export function NewTaskModal({
  projects,
  defaultProjectId,
  defaultStageId,
  stages: knownStages,
  onCreated,
  onClose,
}: NewTaskModalProps) {
  const id = useId();
  const fieldId = (name: string) => `${id}-${name}`;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const initialProjectId = defaultProjectId ?? (projects.length === 1 ? projects[0].id : "");
  const [stagesState, setStagesState] = useState<StagesState>({
    projectId: initialProjectId,
    stages: knownStages ?? null,
  });

  const {
    register,
    handleSubmit,
    control,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      projectId: initialProjectId,
      stageId: defaultStageId ?? "",
      dueDate: "",
      priority: "Medium",
    },
  });

  const projectId = useWatch({ control, name: "projectId" });
  const stagesLoaded = stagesState.projectId === projectId && stagesState.stages !== null;
  const stages = stagesLoaded ? (stagesState.stages ?? []) : [];

  // The stages depend on the project: they are loaded whenever another project is chosen.
  useEffect(() => {
    if (!projectId || (stagesState.projectId === projectId && stagesState.stages !== null)) return;
    let current = true;
    getProject(projectId)
      .then((project) => current && setStagesState({ projectId, stages: project.hasStages ? project.stages : [] }))
      .catch(() => current && setStagesState({ projectId, stages: [] }));
    return () => {
      current = false;
    };
  }, [projectId, stagesState]);

  async function submit(data: FormOutput) {
    if (stages.length > 0 && !data.stageId) {
      setError("stageId", { message: "Elegí una etapa." });
      return;
    }
    setSubmitError(null);
    try {
      const task = await createTask(data.projectId, {
        name: data.name,
        stageId: stages.length > 0 ? data.stageId : undefined,
        status: "Planning",
        priority: data.priority,
        dueDate: data.dueDate,
        hasDeliverable: false,
        tags: [],
      });
      onCreated(task);
    } catch (err) {
      // The form keeps what the user typed so they can retry.
      setSubmitError(createTaskErrorMessage(err));
    }
  }

  const describedBy = (name: keyof FormInput) =>
    errors[name] ? { "aria-invalid": true, "aria-describedby": fieldId(`${name}-error`) } : {};

  const stageId = useWatch({ control, name: "stageId" });
  const detailsHref = projectId
    ? `/projects/${projectId}/tasks/new${stageId ? `?stageId=${stageId}` : ""}`
    : undefined;

  return (
    <Modal title="Nueva tarea" onClose={onClose} busy={isSubmitting}>
      <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-6">
        <div className="flex flex-col gap-4">
          <Field label="Nombre" htmlFor={fieldId("name")} error={errors.name?.message} errorId={fieldId("name-error")}>
            <TextInput
              id={fieldId("name")}
              autoFocus
              maxLength={200}
              placeholder="Ej.: Bocetar logotipo"
              {...describedBy("name")}
              {...register("name")}
            />
          </Field>

          <Field
            label="Proyecto"
            htmlFor={fieldId("projectId")}
            error={errors.projectId?.message}
            errorId={fieldId("projectId-error")}
          >
            {projects.length === 1 ? (
              // Fixed project (created from its own page): shown, not editable. A disabled
              // select would drop its value from the form, so the default value is used instead.
              <TextInput id={fieldId("projectId")} readOnly value={projectLabel(projects[0])} />
            ) : (
              <Select
                id={fieldId("projectId")}
                {...describedBy("projectId")}
                {...register("projectId", { onChange: () => setValue("stageId", "") })}
              >
                <option value="">Elegí un proyecto</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {projectLabel(p)}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            {stages.length > 0 && (
              <Field
                label="Etapa"
                htmlFor={fieldId("stageId")}
                error={errors.stageId?.message}
                errorId={fieldId("stageId-error")}
              >
                <Select id={fieldId("stageId")} {...describedBy("stageId")} {...register("stageId")}>
                  <option value="">Elegí una etapa</option>
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Entrega (opcional)" htmlFor={fieldId("dueDate")}>
              <DateInput id={fieldId("dueDate")} {...register("dueDate")} />
            </Field>
          </div>

          <Controller
            control={control}
            name="priority"
            render={({ field }) => <PriorityPicker value={field.value} onChange={field.onChange} />}
          />

          {detailsHref && (
            <ButtonLink variant="ghost" icon="plus" href={detailsHref} className="w-fit">
              Agregar más detalles
            </ButtonLink>
          )}
        </div>

        {submitError && <Alert>{submitError}</Alert>}

        <ModalActions>
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting || (!!projectId && !stagesLoaded)}>
            {isSubmitting ? "Creando…" : "Crear tarea"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
