"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { getToken, isTokenExpired } from "../services/auth";
import { redirectToLogin } from "../services/session";

const PUBLIC_PATHS = new Set(["/", "/login"]);

/** Sends the user to the login on every navigation where the stored token has already expired. */
export function SessionGuard() {
  const pathname = usePathname();

  useEffect(() => {
    if (PUBLIC_PATHS.has(pathname)) return;
    const token = getToken();
    if (token && isTokenExpired(token)) redirectToLogin();
  }, [pathname]);

  return null;
}
