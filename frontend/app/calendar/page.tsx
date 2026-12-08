"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "../../components/AppShell";
import { Loading } from "../../components/Feedback";
import { GoogleCalendarCard } from "../../components/GoogleCalendarCard";
import { PageHeader } from "../../components/PageHeader";
import { ScheduleEventButton } from "../../components/ScheduleEventButton";
import { apiFetch } from "../../services/api";
import { clearToken, getToken } from "../../services/auth";

type Me = { userId: string; email: string; name: string };

export default function CalendarPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    apiFetch<Me>("/api/auth/me", { headers: { Authorization: `Bearer ${token}` } })
      .then(setMe)
      .catch(() => {
        clearToken(); // expired or invalid token
        router.replace("/login");
      });
  }, [router]);

  return (
    <AppShell active="Mi cuenta">
      <PageHeader
        title="Google Calendar"
        breadcrumb={[{ label: "Mi cuenta", href: "/profile" }, { label: "Google Calendar" }]}
        subtitle={me && `Sesión iniciada como ${me.email}`}
        actions={<ScheduleEventButton />}
      />
      {me ? <GoogleCalendarCard /> : <Loading />}
    </AppShell>
  );
}
