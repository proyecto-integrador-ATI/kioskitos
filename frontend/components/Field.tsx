import type { ComponentProps, ReactNode } from "react";
import { Icon } from "./Icon";

/**
 * Form field of the Figma "Field" component: a label above a control.
 * The controls below (TextInput, TextArea, Select, DateInput) are its "Type" variants and
 * accept react-hook-form's register() props, ref included.
 */
type FieldProps = {
  label: ReactNode;
  /** Id of the control, so clicking the label focuses it. */
  htmlFor: string;
  /** Validation message, shown in red below the control. */
  error?: string;
  /** Id of the error message; pass the same id as aria-describedby of the control. */
  errorId?: string;
  className?: string;
  children: ReactNode;
};

export function Field({ label, htmlFor, error, errorId, className = "", children }: FieldProps) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <label htmlFor={htmlFor} className="text-small-strong text-green">
        {label}
      </label>
      {children}
      {error && (
        <p id={errorId} className="text-caption text-red-strong">
          {error}
        </p>
      )}
    </div>
  );
}

/** Classes of the Figma "Control" box. */
export const controlClass =
  "w-full min-h-10 rounded-md border border-line-strong bg-cream px-3 py-2 text-small text-green placeholder:text-secondary disabled:opacity-60 aria-[invalid=true]:border-red";

export function TextInput({ className = "", ...props }: ComponentProps<"input">) {
  return <input className={`${controlClass} ${className}`} {...props} />;
}

export function TextArea({ className = "", rows = 3, ...props }: ComponentProps<"textarea">) {
  return <textarea rows={rows} className={`${controlClass} min-h-[88px] ${className}`} {...props} />;
}

export function Select({ className = "", children, ...props }: ComponentProps<"select">) {
  return (
    <div className="relative">
      <select className={`${controlClass} cursor-pointer appearance-none pr-9 ${className}`} {...props}>
        {children}
      </select>
      <Icon name="chevron-down" size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2" />
    </div>
  );
}

export function DateInput({ className = "", ...props }: Omit<ComponentProps<"input">, "type">) {
  return (
    <div className="relative">
      <input type="date" className={`${controlClass} field-date pr-9 ${className}`} {...props} />
      <Icon name="calendar" size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2" />
    </div>
  );
}
