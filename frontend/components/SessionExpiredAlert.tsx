"use client";

import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { hasValidSession, subscribeToToken } from "../services/auth";
import { expiredLoginUrl, SESSION_EXPIRED_MESSAGE } from "../services/session";
import { Button } from "./Button";

/**
 * Expired-session notice for a failed submit. It navigates on the client so the hidden page keeps
 * what the user typed, and it disappears once the user has signed in again.
 */
export function SessionExpiredAlert() {
  const router = useRouter();
  const signedIn = useSyncExternalStore(subscribeToToken, hasValidSession, () => false);

  if (signedIn) return null;

  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-md border border-red bg-white px-3 py-2">
      <p className="text-small text-red">{SESSION_EXPIRED_MESSAGE}</p>
      <Button variant="secondary" onClick={() => router.push(expiredLoginUrl())}>
        Ingresar de nuevo
      </Button>
    </div>
  );
}
