"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { AppShell } from "../../../components/AppShell";
import { ClientForm, EMPTY_CLIENT_FORM, type ClientFormData } from "../../../components/ClientForm";
import { PageHeader } from "../../../components/PageHeader";
import { getToken } from "../../../services/auth";
import { registerClient } from "../../../services/clients";

const noSubscribe = () => () => {};

export default function NewClientPage() {
  const router = useRouter();
  const isClient = useSyncExternalStore(noSubscribe, () => true, () => false);

  useEffect(() => {
    if (!getToken()) router.replace("/login");
  }, [router]);

  async function save(data: ClientFormData) {
    const client = await registerClient(data);
    return (
      <>
        Registramos a {client.name}.{" "}
        <Link href={`/clients/${client.id}`} className="font-medium underline">
          Ver cliente
        </Link>
      </>
    );
  }

  return (
    <AppShell active="Clientes">
      <PageHeader title="Nuevo cliente" breadcrumb={[{ label: "Clientes", href: "/clients" }, { label: "Nuevo cliente" }]} />
      {/* useFieldArray creates random ids, so the form must not be prerendered. */}
      {isClient && getToken() !== null && (
        <ClientForm
          defaultValues={EMPTY_CLIENT_FORM}
          submitLabel="Crear cliente"
          submittingLabel="Creando…"
          failureMessage="No pudimos registrar el cliente. Probá de nuevo."
          onSubmit={save}
          cancelHref="/clients"
        />
      )}
    </AppShell>
  );
}
