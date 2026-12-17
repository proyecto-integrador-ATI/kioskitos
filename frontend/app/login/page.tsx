"use client";

import { GoogleLogin, GoogleOAuthProvider } from "@react-oauth/google";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useState } from "react";
import { Notice } from "../../components/Feedback";
import { Logo } from "../../components/Logo";
import { apiFetch } from "../../services/api";
import { hasValidSession, saveToken } from "../../services/auth";
import { safeNextPath, SESSION_EXPIRED_MESSAGE } from "../../services/session";

type AuthResult = { accessToken: string; name: string; isNewUser: boolean };

// Enough 90px stripes to cover very wide screens; the awning clips the rest.
const AWNING_STRIPES = 24;

// Entrance timing (ms): the stripes unroll left to right, then the notes are stuck one by one.
const STRIPE_DELAY = 25;
const NOTES_START = 450;
const NOTE_DELAY = 150;
// The text (logo, title, sign-in) fades up in that order while the awning unrolls.
const TEXT_START = 100;
const TEXT_DELAY = 100;

type SampleNote = {
  due: string;
  name: string;
  context: string;
  status: string;
  paper: string;
  ink: string;
  position: string;
  /** Tilt in degrees, clockwise. */
  tilt: number;
};

// Example tasks of the "Vista previa" board in the Figma login (option B2).
const SAMPLE_NOTES: SampleNote[] = [
  {
    due: "Hoy",
    name: "Bocetar logotipo",
    context: "Luna Café · Identidad visual",
    status: "En revisión",
    paper: "fill-yellow",
    ink: "text-green border-green",
    position: "left-[48px] top-[72px]",
    tilt: -4,
  },
  {
    due: "Mañana",
    name: "Ajustar página de inicio",
    context: "Estudio Sur · Sitio web",
    status: "En curso",
    paper: "fill-blue",
    ink: "text-cream border-cream",
    position: "left-[272px] top-[140px]",
    tilt: 5,
  },
  {
    due: "Listo",
    name: "Relevar referencias",
    context: "Luna Café · Identidad visual",
    status: "Finalizado",
    paper: "fill-light-green",
    ink: "text-green border-green",
    position: "left-[96px] top-[340px]",
    tilt: 2,
  },
];

function Awning() {
  return (
    <div className="flex h-[120px] w-full shrink-0 overflow-hidden" aria-hidden="true">
      {Array.from({ length: AWNING_STRIPES }, (_, i) => (
        <div
          key={i}
          className={`h-full w-[90px] shrink-0 rounded-b-[45px] motion-safe:animate-awning-drop ${i % 2 === 0 ? "bg-yellow" : "bg-green"}`}
          style={{ animationDelay: `${i * STRIPE_DELAY}ms` }}
        />
      ))}
    </div>
  );
}

function Note({ note, index }: { note: SampleNote; index: number }) {
  return (
    // The outer layer owns the tilt (rotate); the inner one the entrance (transform), so they don't clash.
    <div className={`absolute ${note.position}`} style={{ rotate: `${note.tilt}deg` }}>
      <div
        className={`relative flex h-[220px] w-[240px] flex-col gap-2 p-6 motion-safe:animate-note-stick ${note.ink}`}
        style={{ animationDelay: `${NOTES_START + index * NOTE_DELAY}ms` }}
      >
        <svg className="absolute inset-0" width="240" height="220" viewBox="0 0 240 220">
          <path d="M0 0H240V190L210 220H0Z" className={note.paper} />
          <path d="M240 190H210V220Z" fill="black" fillOpacity="0.15" />
        </svg>
        <p className="relative text-caption-strong">{note.due}</p>
        <p className="relative font-[family-name:var(--font-boldonse)] text-[22px]">{note.name}</p>
        <p className="relative text-caption">{note.context}</p>
        <span className="relative self-start rounded-full border-[1.5px] px-3 py-1 text-caption-strong">
          {note.status}
        </span>
      </div>
    </div>
  );
}

// Read on demand, not with useSearchParams, so the redirect does not wait for a Suspense boundary.
const afterLoginPath = () => safeNextPath(new URLSearchParams(window.location.search).get("next")) ?? "/home";

function ExpiredSessionNotice() {
  const expired = useSearchParams().get("expired") === "1";
  return expired ? <Notice>{SESSION_EXPIRED_MESSAGE}</Notice> : null;
}

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hasValidSession()) router.replace(afterLoginPath());
  }, [router]);

  // The page stays hidden (cacheComponents) after leaving it, so drop a stale error.
  useLayoutEffect(() => () => setError(null), []);

  async function handleLogin(idToken?: string) {
    if (!idToken) {
      setError("No pudimos obtener tu cuenta de Google.");
      return;
    }
    try {
      const result = await apiFetch<AuthResult>("/api/auth/google", {
        method: "POST",
        body: JSON.stringify({ idToken }),
      });
      saveToken(result.accessToken);
      router.replace(afterLoginPath());
    } catch {
      setError("No pudimos iniciar sesión. Probá de nuevo.");
    }
  }

  return (
    <GoogleOAuthProvider clientId={process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? ""}>
      <main className="flex min-h-screen flex-1 flex-col bg-cream text-green">
        <Awning />

        <div className="flex flex-1 items-center justify-center gap-10 px-8 py-16 lg:justify-between lg:px-[120px]">
          <section className="flex w-full max-w-[600px] flex-col items-start gap-7">
            <div className="motion-safe:animate-fade-up" style={{ animationDelay: `${TEXT_START}ms` }}>
              <Logo height={72} />
            </div>
            <h1
              className="text-header1 motion-safe:animate-fade-up"
              style={{ animationDelay: `${TEXT_START + TEXT_DELAY}ms` }}
            >
              Ordená todos tus proyectos en un solo lugar
            </h1>
            {/* useSearchParams needs a Suspense boundary because cacheComponents is enabled. */}
            <Suspense fallback={null}>
              <ExpiredSessionNotice />
            </Suspense>
            <div
              className="flex flex-col items-start gap-3 motion-safe:animate-fade-up"
              style={{ animationDelay: `${TEXT_START + 2 * TEXT_DELAY}ms` }}
            >
              <GoogleLogin
                text="continue_with"
                shape="pill"
                onSuccess={(c) => handleLogin(c.credential)}
                onError={() => setError("No pudimos conectar con Google.")}
              />
              <p className="text-caption">Al continuar, aceptás los Términos de uso y la Política de privacidad.</p>
              {error && (
                <p role="alert" className="text-small text-red">
                  {error}
                </p>
              )}
            </div>
          </section>

          {/* Decorative preview of tasks as post-its; hidden where it does not fit next to the form. */}
          <div
            className="relative hidden h-[640px] w-[560px] shrink-0 rounded-[32px] bg-ash lg:block"
            aria-hidden="true"
          >
            {SAMPLE_NOTES.map((note, i) => (
              <Note key={note.name} note={note} index={i} />
            ))}
          </div>
        </div>
      </main>
    </GoogleOAuthProvider>
  );
}
