"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useLayoutEffect, useState, type ReactNode } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "../services/apiError";
import type { Client } from "../services/clients";
import { Button, ButtonLink } from "./Button";
import { Alert, Notice } from "./Feedback";
import { Field, TextArea, TextInput } from "./Field";
import { SESSION_EXPIRED_MESSAGE } from "../services/session";

const optional = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((v) => v || null);

const isValidPhone = (v: string) => {
  const digits = v.replace(/\D/g, "").length;
  return /^\+?[\d\s()-]+$/.test(v) && digits >= 8 && digits <= 15;
};

const contactSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio.").max(200, "Máximo 200 caracteres."),
  email: z
    .string()
    .trim()
    .min(1, "El email es obligatorio.")
    .max(320, "Máximo 320 caracteres.")
    .pipe(z.email("Ingresá un email válido.")),
  phone: z
    .string()
    .trim()
    .min(1, "El teléfono es obligatorio.")
    .max(30, "Máximo 30 caracteres.")
    .refine(isValidPhone, "Ingresá un teléfono válido, por ejemplo 099 123 456 o +598 2 123 4567."),
});

const clientSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio.").max(200, "Máximo 200 caracteres."),
  industry: optional(100, "Máximo 100 caracteres."),
  notes: optional(2000, "Máximo 2000 caracteres."),
  contacts: z.array(contactSchema).min(1, "Agregá al menos una persona de contacto."),
});

export type ClientFormValues = z.input<typeof clientSchema>;
export type ClientFormData = z.output<typeof clientSchema>;

const EMPTY_CONTACT = { name: "", email: "", phone: "" };
export const EMPTY_CLIENT_FORM: ClientFormValues = { name: "", industry: "", notes: "", contacts: [EMPTY_CONTACT] };

export const toFormValues = (client: Client): ClientFormValues => ({
  name: client.name,
  industry: client.industry ?? "",
  notes: client.notes ?? "",
  contacts: client.contacts.map(({ name, email, phone }) => ({ name, email, phone })),
});

type Result = { kind: "success"; message: ReactNode } | { kind: "error"; message: string } | null;

type Props = {
  defaultValues: ClientFormValues;
  submitLabel: string;
  submittingLabel: string;
  /** Shown for errors other than 400 and 401. */
  failureMessage: string;
  /** Saves the client and returns the success message shown below the form. */
  onSubmit: (data: ClientFormData) => Promise<ReactNode>;
  /** Clears the form after saving (registration); editing keeps the saved values. */
  resetOnSuccess?: boolean;
  /** "Cancelar" goes back here. */
  cancelHref: string;
};

/** Client form of the Figma "Nuevo cliente" screen, shared by create and edit. */
export function ClientForm({
  defaultValues,
  submitLabel,
  submittingLabel,
  failureMessage,
  onSubmit,
  resetOnSuccess = true,
  cancelHref,
}: Props) {
  const [result, setResult] = useState<Result>(null);

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ClientFormValues, unknown, ClientFormData>({
    resolver: zodResolver(clientSchema),
    defaultValues,
  });
  const contacts = useFieldArray({ control, name: "contacts" });

  // cacheComponents hides the page instead of unmounting it.
  useLayoutEffect(() => () => setResult(null), []);

  async function submit(data: ClientFormData) {
    setResult(null);
    try {
      const message = await onSubmit(data);
      if (resetOnSuccess) reset(defaultValues);
      setResult({ kind: "success", message });
    } catch (err) {
      const message =
        err instanceof ApiError && err.status === 400
          ? "Revisá los datos ingresados."
          : err instanceof ApiError && err.status === 401
            ? SESSION_EXPIRED_MESSAGE
            : failureMessage;
      setResult({ kind: "error", message });
    }
  }

  const invalid = (error: unknown, id: string) =>
    error ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {};

  return (
    <form
      onSubmit={handleSubmit(submit)}
      onChange={() => setResult(null)}
      noValidate
      className="flex max-w-[720px] flex-col gap-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" htmlFor="name" error={errors.name?.message} errorId="name-error">
          <TextInput id="name" placeholder="Ej.: Luna Café" {...invalid(errors.name, "name")} {...register("name")} />
        </Field>
        <Field label="Rubro (opcional)" htmlFor="industry" error={errors.industry?.message} errorId="industry-error">
          <TextInput
            id="industry"
            placeholder="Ej.: Gastronomía"
            {...invalid(errors.industry, "industry")}
            {...register("industry")}
          />
        </Field>
      </div>

      <Field label="Notas (opcional)" htmlFor="notes" error={errors.notes?.message} errorId="notes-error">
        <TextArea
          id="notes"
          placeholder="Lo que quieras recordar de este cliente"
          {...invalid(errors.notes, "notes")}
          {...register("notes")}
        />
      </Field>

      {contacts.fields.map((field, i) => {
        const e = errors.contacts?.[i];
        const prefix = `contact-${i}`;
        const title = contacts.fields.length > 1 ? `Persona de contacto ${i + 1}` : "Persona de contacto";
        return (
          <fieldset key={field.id} className="relative flex flex-col gap-4 pt-2">
            <legend className="float-left pt-2 text-special-header text-green">{title}</legend>
            {contacts.fields.length > 1 && (
              <Button
                variant="danger"
                onClick={() => contacts.remove(i)}
                aria-label={`Quitar ${title}`}
                className="absolute top-0 right-0"
              >
                Quitar
              </Button>
            )}
            <Field label="Nombre" htmlFor={`${prefix}-name`} error={e?.name?.message} errorId={`${prefix}-name-error`}>
              <TextInput
                id={`${prefix}-name`}
                placeholder="Ej.: Ana Pérez"
                {...invalid(e?.name, `${prefix}-name`)}
                {...register(`contacts.${i}.name`)}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Email" htmlFor={`${prefix}-email`} error={e?.email?.message} errorId={`${prefix}-email-error`}>
                <TextInput
                  id={`${prefix}-email`}
                  type="email"
                  placeholder="ana@ejemplo.com"
                  {...invalid(e?.email, `${prefix}-email`)}
                  {...register(`contacts.${i}.email`)}
                />
              </Field>
              <Field label="Teléfono" htmlFor={`${prefix}-phone`} error={e?.phone?.message} errorId={`${prefix}-phone-error`}>
                <TextInput
                  id={`${prefix}-phone`}
                  type="tel"
                  placeholder="099 000 000"
                  {...invalid(e?.phone, `${prefix}-phone`)}
                  {...register(`contacts.${i}.phone`)}
                />
              </Field>
            </div>
          </fieldset>
        );
      })}

      <Button variant="secondary" icon="plus" onClick={() => contacts.append(EMPTY_CONTACT)} className="w-fit">
        Agregar otro contacto
      </Button>

      <div className="flex flex-wrap items-center gap-2 pt-2">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? submittingLabel : submitLabel}
        </Button>
        <ButtonLink variant="ghost" href={cancelHref}>
          Cancelar
        </ButtonLink>
      </div>

      {result?.kind === "success" && <Notice>{result.message}</Notice>}
      {result?.kind === "error" && <Alert>{result.message}</Alert>}
    </form>
  );
}
