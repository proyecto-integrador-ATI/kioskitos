"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { Controller, useForm, useWatch, type RegisterOptions } from "react-hook-form";
import { z } from "zod";
import { listClients } from "../services/clients";
import { addDays, daysBetween, todayIso } from "../services/dates";
import {
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_TITLE_MAX_LENGTH,
  fromEventDates,
  LINK_TYPE_LABELS,
  toEventDates,
  type CalendarEvent,
  type CreateEventInput,
  type EventLinkType,
} from "../services/events";
import { getGoogleCalendarStatus, type GoogleCalendarStatus } from "../services/googleCalendar";
import { getProject, listProjects } from "../services/projects";
import { listProjectTasks } from "../services/tasks";
import { Button } from "./Button";
import { Checkbox } from "./Checkbox";
import { Alert } from "./Feedback";
import { DateInput, Field, Select, TextArea, TextInput } from "./Field";
import { ModalActions } from "./Modal";

const LINK_TYPES = Object.keys(LINK_TYPE_LABELS) as EventLinkType[];

/** Placeholder of the entity select, and the message when it is empty. */
const LINK_TEXTS: Record<EventLinkType, { pick: string; empty: string }> = {
  Client: { pick: "Elegí un cliente", empty: "No tenés clientes" },
  Project: { pick: "Elegí un proyecto", empty: "No tenés proyectos" },
  Stage: { pick: "Elegí una etapa", empty: "El proyecto no tiene etapas" },
  Task: { pick: "Elegí una tarea", empty: "El proyecto no tiene tareas" },
};

/** Stages and tasks are picked inside a project. */
const needsProject = (type: string | undefined) => type === "Stage" || type === "Task";

const eventSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "El título es obligatorio.")
      .max(EVENT_TITLE_MAX_LENGTH, `El título no puede superar los ${EVENT_TITLE_MAX_LENGTH} caracteres.`),
    isAllDay: z.boolean(),
    startDate: z.string().min(1, "Elegí la fecha de inicio."),
    startTime: z.string(),
    endDate: z.string(),
    endTime: z.string(),
    description: z
      .string()
      .trim()
      .max(EVENT_DESCRIPTION_MAX_LENGTH, `La descripción no puede superar los ${EVENT_DESCRIPTION_MAX_LENGTH} caracteres.`),
    linkType: z.enum(["", ...LINK_TYPES]),
    linkProjectId: z.string(),
    linkId: z.string(),
  })
  .superRefine((data, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });

    if (data.isAllDay) {
      if (data.endDate && data.endDate < data.startDate) {
        issue("endDate", "La fecha de fin no puede ser anterior a la de inicio.");
      }
    } else {
      if (!data.startTime) issue("startTime", "Elegí la hora de inicio.");
      if (!data.endDate) issue("endDate", "Elegí la fecha de fin.");
      if (!data.endTime) issue("endTime", "Elegí la hora de fin.");
      // Both are "YYYY-MM-DDTHH:mm", so comparing the strings compares the times.
      const start = `${data.startDate}T${data.startTime}`;
      const end = `${data.endDate}T${data.endTime}`;
      if (data.startTime && data.endDate && data.endTime && end <= start) {
        issue("endTime", "El fin tiene que ser posterior al inicio.");
      }
    }

    if (needsProject(data.linkType) && !data.linkProjectId) {
      issue("linkProjectId", "Elegí un proyecto.");
    } else if (data.linkType && !data.linkId) {
      issue("linkId", `${LINK_TEXTS[data.linkType].pick}.`);
    }
  });

type FormInput = z.input<typeof eventSchema>;
type FormOutput = z.output<typeof eventSchema>;

/** Entity the form opens linked to ("Agendar evento"). Stages and tasks also carry their project. */
export type EventFormLink = { type: EventLinkType; id: string; projectId?: string };

type Option = { id: string; name: string };

/** What the form submits, for creating and for editing. */
export type EventFormInput = CreateEventInput;

type EventFormProps = {
  initialLink?: EventFormLink;
  /** Date to start from, e.g. the due date of the linked entity ("YYYY-MM-DD"). */
  suggestedDate?: string;
  /** Times to start from ("HH:mm"), e.g. the slot clicked on the calendar; "allDay" for a day of the month view. */
  suggestedTimes?: EventFormTimes;
  /** Event to edit: fills the form with its data. */
  event?: CalendarEvent;
  submitLabel?: string;
  submittingLabel?: string;
  onCancel: () => void;
  /** Saves the event. Returns an error message to show, or null when it worked. */
  onSubmit: (input: EventFormInput) => Promise<string | null>;
};

/** Times a new event starts with. */
export type EventFormTimes = { startTime: string; endTime: string } | "allDay";

function blankValues(initialLink?: EventFormLink, suggestedDate?: string, suggestedTimes?: EventFormTimes): FormInput {
  const date = suggestedDate ?? todayIso();
  const times = suggestedTimes && suggestedTimes !== "allDay" ? suggestedTimes : { startTime: "09:00", endTime: "10:00" };
  return {
    title: "",
    isAllDay: suggestedTimes === "allDay",
    startDate: date,
    startTime: times.startTime,
    endDate: date,
    endTime: times.endTime,
    description: "",
    linkType: initialLink?.type ?? "",
    linkProjectId: needsProject(initialLink?.type) ? (initialLink?.projectId ?? "") : "",
    linkId: initialLink?.id ?? "",
  };
}

function eventValues(event: CalendarEvent): FormInput {
  const link = event.link;
  return {
    title: event.title,
    ...fromEventDates(event),
    description: event.description ?? "",
    linkType: link?.type ?? "",
    linkProjectId: link && needsProject(link.type) ? (link.projectId ?? "") : "",
    linkId: link?.id ?? "",
  };
}

function toInput(data: FormOutput): EventFormInput {
  return {
    title: data.title,
    description: data.description || undefined,
    ...toEventDates({ ...data, endDate: data.endDate || data.startDate }),
    link: data.linkType ? { type: data.linkType, id: data.linkId } : undefined,
  };
}

/** Loads the options of the entity select: clients, projects, or the stages or tasks of a project. */
function useLinkOptions(linkType: FormInput["linkType"], projectId: string) {
  const [clients, setClients] = useState<Option[] | null>(null);
  const [projects, setProjects] = useState<Option[] | null>(null);
  // Remembers which project and type they belong to, so a stale list is never shown.
  const [children, setChildren] = useState<{ type: string; projectId: string; options: Option[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The lists are small and the selector needs them as soon as a type is picked.
  useEffect(() => {
    const failed = () => setError("No pudimos cargar tus clientes y proyectos.");
    listClients()
      .then((list) => setClients(list.map((c) => ({ id: c.id, name: c.name }))))
      .catch(failed);
    listProjects()
      .then((list) => setProjects(list.map((p) => ({ id: p.id, name: `${p.name} · ${p.clientName}` }))))
      .catch(failed);
  }, []);

  useEffect(() => {
    if (!needsProject(linkType) || !projectId) return;
    let current = true;
    const load =
      linkType === "Stage"
        ? getProject(projectId).then((p) => p.stages)
        : listProjectTasks(projectId);
    load
      .then((items) => {
        if (current) setChildren({ type: linkType, projectId, options: items.map((i) => ({ id: i.id, name: i.name })) });
      })
      .catch(() => current && setError("No pudimos cargar las etapas o tareas del proyecto."));
    return () => {
      current = false;
    };
  }, [linkType, projectId]);

  const childOptions =
    children?.type === linkType && children.projectId === projectId ? children.options : null;
  const entityOptions = linkType === "Client" ? clients : linkType === "Project" ? projects : childOptions;

  return { projects, entityOptions, error };
}

/** Google Calendar connection status, or null while loading or if it could not be checked. */
function useCalendarStatus() {
  const [status, setStatus] = useState<GoogleCalendarStatus | null>(null);

  useEffect(() => {
    let current = true;
    // Without a status the form shows no warning: the result of creating the event still says it.
    getGoogleCalendarStatus()
      .then((r) => current && setStatus(r.status))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  return status;
}

/** Warns before saving that the event will stay pending because Google Calendar is not usable. */
function PendingSyncWarning({ status }: { status: Exclude<GoogleCalendarStatus, "Connected"> }) {
  const reconnect = status === "NeedsReconnect";
  return (
    <div role="status" className="flex flex-col gap-1 rounded-md border border-line bg-selected px-3 py-2 text-small text-green">
      <p>
        {reconnect
          ? "Tu conexión con Google Calendar dejó de funcionar."
          : "Todavía no conectaste Google Calendar."}{" "}
        El evento se va a guardar en Kioskitos, pero va a quedar pendiente de sincronizar.
      </p>
      <Link href="/profile" className="w-fit underline">
        {reconnect ? "Volver a conectar Google Calendar" : "Conectar Google Calendar"}
      </Link>
    </div>
  );
}

/**
 * Fields of the event modals ("Nuevo evento", "Agendar evento" and "Editar evento"), with the link
 * selector (type + entity). The ids are prefixed because the modal opens over pages with their own forms.
 */
export function EventForm({
  initialLink,
  suggestedDate,
  suggestedTimes,
  event,
  submitLabel = "Crear evento",
  submittingLabel = "Creando…",
  onCancel,
  onSubmit,
}: EventFormProps) {
  const prefix = useId();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(eventSchema),
    defaultValues: event ? eventValues(event) : blankValues(initialLink, suggestedDate, suggestedTimes),
  });

  const isAllDay = useWatch({ control, name: "isAllDay" });
  const linkType = useWatch({ control, name: "linkType" });
  const linkProjectId = useWatch({ control, name: "linkProjectId" });
  const { projects, entityOptions, error: listError } = useLinkOptions(linkType, linkProjectId);
  const calendarStatus = useCalendarStatus();

  async function submit(data: FormOutput) {
    setSubmitError(null);
    // On error the form keeps what the user typed so they can retry.
    setSubmitError(await onSubmit(toInput(data)));
  }

  type FieldName = "title" | "startDate" | "startTime" | "endDate" | "endTime" | "description";
  const id = (field: string) => `${prefix}-${field}`;
  const fieldProps = (field: FieldName, options?: RegisterOptions<FormInput, FieldName>) => ({
    id: id(field),
    "aria-invalid": !!errors[field],
    "aria-describedby": errors[field] ? id(`${field}-error`) : undefined,
    ...register(field, options),
  });
  const fieldError = (field: FieldName | "linkProjectId" | "linkId") => ({
    htmlFor: id(field),
    error: errors[field]?.message,
    errorId: id(`${field}-error`),
  });

  const startDateProps = fieldProps("startDate");

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-4">
      <Field label="Título" {...fieldError("title")}>
        <TextInput {...fieldProps("title")} autoFocus maxLength={EVENT_TITLE_MAX_LENGTH} placeholder="Ej.: Entrega" />
      </Field>

      <Checkbox label="Todo el día" {...register("isAllDay")} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fecha de inicio" {...fieldError("startDate")}>
          <DateInput
            {...startDateProps}
            // Moving the start moves the end by the same days, like Google Calendar: the event keeps
            // its length. Otherwise a suggested due date would stay as the end of an earlier event.
            // Read before the form takes the change, so getValues still has the previous start.
            onChange={(e) => {
              const [previous, start, end] = [getValues("startDate"), e.target.value, getValues("endDate")];
              if (previous && start && end) setValue("endDate", addDays(end, daysBetween(previous, start)));
              return startDateProps.onChange(e);
            }}
          />
        </Field>
        {!isAllDay && (
          <Field label="Hora de inicio" {...fieldError("startTime")}>
            <TextInput {...fieldProps("startTime")} type="time" />
          </Field>
        )}
        <Field label={isAllDay ? "Fecha de fin (opcional)" : "Fecha de fin"} {...fieldError("endDate")}>
          <DateInput {...fieldProps("endDate")} />
        </Field>
        {!isAllDay && (
          <Field label="Hora de fin" {...fieldError("endTime")}>
            <TextInput {...fieldProps("endTime")} type="time" />
          </Field>
        )}
      </div>

      <Field label="Descripción (opcional)" {...fieldError("description")}>
        <TextArea {...fieldProps("description")} maxLength={EVENT_DESCRIPTION_MAX_LENGTH} />
      </Field>

      <fieldset className="flex flex-col gap-4">
        <legend className="sr-only">Vínculo del evento</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vincular a (opcional)" htmlFor={id("linkType")}>
            <Select
              id={id("linkType")}
              {...register("linkType", {
                onChange: () => {
                  setValue("linkProjectId", "");
                  setValue("linkId", "");
                },
              })}
            >
              <option value="">Sin vínculo</option>
              {LINK_TYPES.map((type) => (
                <option key={type} value={type}>
                  {LINK_TYPE_LABELS[type]}
                </option>
              ))}
            </Select>
          </Field>

          {needsProject(linkType) && (
            <Field label="Proyecto" {...fieldError("linkProjectId")}>
              <Controller
                control={control}
                name="linkProjectId"
                render={({ field }) => (
                  <OptionSelect
                    id={id("linkProjectId")}
                    invalid={!!errors.linkProjectId}
                    value={field.value}
                    onChange={(value) => {
                      field.onChange(value);
                      setValue("linkId", "");
                    }}
                    options={projects}
                    placeholder={LINK_TEXTS.Project.pick}
                    emptyText={LINK_TEXTS.Project.empty}
                  />
                )}
              />
            </Field>
          )}

          {linkType && (!needsProject(linkType) || linkProjectId) && (
            <Field label={LINK_TYPE_LABELS[linkType]} {...fieldError("linkId")}>
              <Controller
                control={control}
                name="linkId"
                render={({ field }) => (
                  <OptionSelect
                    id={id("linkId")}
                    invalid={!!errors.linkId}
                    value={field.value}
                    onChange={field.onChange}
                    options={entityOptions}
                    placeholder={LINK_TEXTS[linkType].pick}
                    emptyText={LINK_TEXTS[linkType].empty}
                  />
                )}
              />
            </Field>
          )}
        </div>
        {listError && <Alert>{listError}</Alert>}
      </fieldset>

      {calendarStatus && calendarStatus !== "Connected" && <PendingSyncWarning status={calendarStatus} />}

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

type OptionSelectProps = {
  id: string;
  invalid: boolean;
  value: string;
  onChange: (value: string) => void;
  /** Null while loading. */
  options: Option[] | null;
  placeholder: string;
  emptyText: string;
};

/**
 * Select of entities whose options arrive later. It is controlled, so a preselected value
 * ("Agendar evento") shows as soon as its option exists.
 */
function OptionSelect({ id, invalid, value, onChange, options, placeholder, emptyText }: OptionSelectProps) {
  const firstOption = options === null ? "Cargando…" : options.length === 0 ? emptyText : placeholder;
  return (
    <Select
      id={id}
      aria-invalid={invalid}
      aria-describedby={invalid ? `${id}-error` : undefined}
      disabled={options === null}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{firstOption}</option>
      {options?.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </Select>
  );
}
