import type { ReactNode } from "react";
import { Button } from "./Button";

/** Error message box (role="alert"). */
export function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md border border-red bg-white px-3 py-2 text-small text-red-strong">
      {children}
    </p>
  );
}

/** Success or information message box (role="status"). */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="rounded-md border border-line bg-selected px-3 py-2 text-small text-green">
      {children}
    </p>
  );
}

/** "Cargando…" line while data loads. */
export function Loading({ children = "Cargando…" }: { children?: ReactNode }) {
  return (
    <p role="status" className="text-small text-secondary">
      {children}
    </p>
  );
}

/** Load error with an optional retry. */
export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3">
      <p className="text-small text-red-strong">{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </div>
  );
}

/** Empty state of a list: a message and an optional action. */
export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-[10px] border border-dashed border-line px-6 py-12 text-center">
      <p className="text-small-strong text-green">{title}</p>
      {description && <p className="text-small text-secondary">{description}</p>}
      {action}
    </div>
  );
}
