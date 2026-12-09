"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppShell } from "../../components/AppShell";
import { EventList } from "../../components/EventList";
import { PageHeader, SectionTitle } from "../../components/PageHeader";
import { ScheduleEventButton } from "../../components/ScheduleEventButton";
import { getToken } from "../../services/auth";

const noSubscribe = () => () => {};

/** "Planificación": the user's upcoming events, linked or not, in chronological order. */
export default function PlanningPage() {
  const router = useRouter();
  // The token lives in localStorage, so it is only known in the browser.
  const signedIn = useSyncExternalStore(noSubscribe, () => getToken() !== null, () => false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!getToken()) router.replace("/login");
  }, [router]);

  const newEvent = <ScheduleEventButton onSaved={() => setReloadKey((k) => k + 1)} />;

  return (
    <AppShell active="Planificación">
      <PageHeader title="Planificación" actions={newEvent} />
      <section aria-labelledby="upcoming-events" className="flex max-w-[720px] flex-col gap-4">
        <SectionTitle id="upcoming-events">Próximos eventos</SectionTitle>
        {signedIn && (
          <EventList
            range="upcoming"
            reloadKey={reloadKey}
            emptyTitle="No tenés eventos próximos"
            emptyDescription="Agendá reuniones, entregas o recordatorios y se sincronizan con tu Google Calendar."
          />
        )}
      </section>
    </AppShell>
  );
}
