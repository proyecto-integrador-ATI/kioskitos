"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { AppShell } from "../../components/AppShell";
import { Button } from "../../components/Button";
import { Alert, Loading, Notice } from "../../components/Feedback";
import { Field as FormField, TextInput } from "../../components/Field";
import { GoogleCalendarCard } from "../../components/GoogleCalendarCard";
import { PageHeader, SectionTitle } from "../../components/PageHeader";
import { ScheduleEventButton } from "../../components/ScheduleEventButton";
import { ApiError } from "../../services/apiError";
import { clearToken, getToken } from "../../services/auth";
import { getMyProfile, updateMyProfile, type UserProfile } from "../../services/users";

/**
 * Form rules. Fields are edited as strings and the schema turns them into the
 * payload the backend expects (trimmed, empty optional fields as null).
 */
const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio.")
    .max(200, "El nombre no puede superar los 200 caracteres."),
  industry: z
    .string()
    .trim()
    .max(100, "El rubro no puede superar los 100 caracteres.")
    .transform((v) => v || null),
  hourlyRate: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || (Number.isFinite(Number(v)) && Number(v) >= 0),
      "La tarifa por hora debe ser un número mayor o igual a 0.",
    )
    .transform((v) => (v === "" ? null : Number(v))),
});

type FormInput = z.input<typeof profileSchema>;
type FormOutput = z.output<typeof profileSchema>;
type Field = keyof FormInput;

type Result = { kind: "success" } | { kind: "error"; message: string } | null;

const toFormValues = (p: UserProfile): FormInput => ({
  name: p.name,
  industry: p.industry ?? "",
  hourlyRate: p.hourlyRate === null ? "" : String(p.hourlyRate),
});

/**
 * True when the form differs from the saved profile once normalized
 */
function hasChanges(values: FormInput, profile: UserProfile): boolean {
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return true;
  const { name, industry, hourlyRate } = parsed.data;
  return name !== profile.name || industry !== profile.industry || hourlyRate !== profile.hourlyRate;
}

const FIELDS: Field[] = ["name", "industry", "hourlyRate"];

/** Maps backend ValidationProblemDetails keys ("Name", "HourlyRate") to form fields. */
function toFieldErrors(errors: Record<string, string[]> | undefined) {
  return Object.entries(errors ?? {})
    .map(([key, messages]) => [key.charAt(0).toLowerCase() + key.slice(1), messages[0]] as const)
    .filter((entry): entry is [Field, string] => FIELDS.includes(entry[0] as Field));
}

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [result, setResult] = useState<Result>(null);

  const {
    register,
    handleSubmit,
    reset,
    control,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: "", industry: "", hourlyRate: "" },
  });

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    getMyProfile()
      .then((p) => {
        setProfile(p);
        reset(toFormValues(p));
      })
      .catch(() => {
        clearToken(); // expired or invalid token
        router.replace("/login");
      });
  }, [router, reset]);

  const values = useWatch({ control });

  // With cacheComponents, Next hides the page with <Activity> instead of unmounting it,
  // so state survives navigation. Clear transient feedback when the page is hidden.
  useLayoutEffect(() => {
    return () => {
      setResult(null);
      clearErrors();
    };
  }, [clearErrors]);

  async function onSubmit(data: FormOutput) {
    setResult(null);
    try {
      const updated = await updateMyProfile(data);
      setProfile(updated);
      reset(toFormValues(updated));
      setResult({ kind: "success" });
    } catch (err) {
      // The form keeps what the user typed so they can retry.
      if (err instanceof ApiError && err.status === 400) {
        for (const [field, message] of toFieldErrors(err.problem?.errors)) {
          setError(field, { type: "server", message });
        }
        setResult({ kind: "error", message: "Revisá los datos ingresados." });
      } else if (err instanceof ApiError && err.status === 401) {
        setResult({ kind: "error", message: "Tu sesión venció. Volvé a iniciar sesión." });
      } else {
        setResult({ kind: "error", message: "No pudimos guardar los cambios. Probá de nuevo." });
      }
    }
  }

  function signOut() {
    clearToken();
    // A full reload drops every page kept hidden by cacheComponents with the previous user's data.
    window.location.replace("/login");
  }

  if (!profile) {
    return (
      <AppShell active="Mi cuenta">
        <PageHeader title="Mi cuenta" />
        <Loading />
      </AppShell>
    );
  }

  const dirty = hasChanges(values as FormInput, profile);

  const fieldProps = (field: Field) => ({
    id: field,
    "aria-invalid": !!errors[field],
    "aria-describedby": errors[field] ? `${field}-error` : undefined,
    // Hide the previous result as soon as the user edits the form again.
    ...register(field, { onChange: () => setResult(null) }),
  });

  const fieldError = (field: Field) => ({ error: errors[field]?.message, errorId: `${field}-error` });

  return (
    <AppShell active="Mi cuenta">
      <PageHeader
        title="Mi cuenta"
        actions={
          <Button variant="ghost" onClick={signOut}>
            Cerrar sesión
          </Button>
        }
      />

      <section aria-labelledby="profile-title" className="flex flex-col gap-4">
        <SectionTitle id="profile-title">Perfil</SectionTitle>
        <form
          onSubmit={handleSubmit((data) => (dirty ? onSubmit(data) : undefined))}
          noValidate
          className="flex max-w-[720px] flex-col gap-4"
        >
          <FormField label="Email" htmlFor="email">
            <TextInput id="email" value={profile.email} readOnly disabled />
          </FormField>

          <FormField label="Nombre" htmlFor="name" {...fieldError("name")}>
            <TextInput {...fieldProps("name")} maxLength={200} />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Rubro (opcional)" htmlFor="industry" {...fieldError("industry")}>
              <TextInput {...fieldProps("industry")} maxLength={100} placeholder="Ej.: Diseño gráfico" />
            </FormField>
            <FormField label="Tarifa por hora (opcional)" htmlFor="hourlyRate" {...fieldError("hourlyRate")}>
              <TextInput {...fieldProps("hourlyRate")} type="number" min={0} step="0.01" placeholder="Ej.: 1200" />
            </FormField>
          </div>

          <Button type="submit" disabled={isSubmitting || !dirty} className="w-fit">
            {isSubmitting ? "Guardando…" : "Guardar cambios"}
          </Button>

          {result?.kind === "success" && <Notice>Los cambios se guardaron correctamente.</Notice>}
          {result?.kind === "error" && <Alert>{result.message}</Alert>}
        </form>
      </section>

      <section aria-labelledby="integrations-title" className="flex flex-col gap-4">
        <SectionTitle
          id="integrations-title"
          // Until the events views exist, the agenda's entry point lives next to the Google Calendar connection.
          action={<ScheduleEventButton />}
        >
          Integraciones
        </SectionTitle>
        <GoogleCalendarCard />
      </section>
    </AppShell>
  );
}
