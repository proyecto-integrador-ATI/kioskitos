import Image from "next/image";

/** Icons of the Figma "Iconos" frame (icon/*), exported to public/icons. */
export type IconName =
  | "sun"
  | "folder"
  | "users"
  | "user"
  | "plus"
  | "plus-inverse"
  | "close"
  | "chevron-down"
  | "chevron-down-inverse"
  | "chevrons-up"
  | "chevrons-up-inverse"
  | "equal"
  | "equal-inverse"
  | "grip"
  | "chevron-left"
  | "chevron-right"
  | "search"
  | "calendar"
  | "more"
  | "alert"
  | "clock"
  | "archive";

type IconProps = {
  name: IconName;
  /** Rendered size in px; the Figma frame is 20, buttons use 16 and captions 14. */
  size?: number;
  className?: string;
};

/** Decorative icon: always paired with visible text or an accessible label. */
export function Icon({ name, size = 20, className = "" }: IconProps) {
  return (
    <Image
      src={`/icons/${name}.svg`}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
    />
  );
}
