import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { Icon } from "./Icon";

/** Figma "Style". Use a single primary per screen. */
export type ButtonStyle = "primary" | "secondary" | "ghost" | "danger";

const BASE =
  "inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md px-4 py-2 text-small-strong whitespace-nowrap transition-opacity disabled:pointer-events-none disabled:opacity-40 aria-disabled:pointer-events-none aria-disabled:opacity-40";

const STYLES: Record<ButtonStyle, string> = {
  primary: "bg-green text-cream hover:opacity-90",
  secondary: "border border-line-strong bg-cream text-green hover:bg-white",
  ghost: "text-green hover:bg-selected",
  // Not in Figma: the ghost style in red, for destructive actions outside a confirmation.
  danger: "text-red-strong hover:bg-red/10",
};

/** Classes of a Figma Button, for elements that cannot use the components below. */
export const buttonClass = (variant: ButtonStyle = "primary", className = "") =>
  `${BASE} ${STYLES[variant]} ${className}`;

type CommonProps = {
  variant?: ButtonStyle;
  /** Shows icon/plus before the label (Figma "Show icon"). */
  icon?: "plus";
  children: ReactNode;
};

function ButtonContent({ variant = "primary", icon, children }: CommonProps) {
  return (
    <>
      {icon && <Icon name={variant === "primary" ? "plus-inverse" : "plus"} size={16} />}
      {children}
    </>
  );
}

type ButtonProps = CommonProps & ButtonHTMLAttributes<HTMLButtonElement>;

export function Button({ variant = "primary", icon, children, type = "button", className, ...props }: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, className)} {...props}>
      <ButtonContent variant={variant} icon={icon}>
        {children}
      </ButtonContent>
    </button>
  );
}

type ButtonLinkProps = CommonProps & ComponentProps<typeof Link>;

/** A Figma Button that navigates. */
export function ButtonLink({ variant = "primary", icon, children, className, ...props }: ButtonLinkProps) {
  return (
    <Link className={buttonClass(variant, className)} {...props}>
      <ButtonContent variant={variant} icon={icon}>
        {children}
      </ButtonContent>
    </Link>
  );
}
