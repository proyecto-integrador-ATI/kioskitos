import type { ComponentProps, ReactNode } from "react";

type CheckboxProps = Omit<ComponentProps<"input">, "type"> & { label: ReactNode };

/** Figma "Checkbox": a real checkbox drawn with the design's box and check. */
export function Checkbox({ label, className = "", ...props }: CheckboxProps) {
  return (
    <label className={`inline-flex w-fit cursor-pointer items-center gap-2 text-small text-green ${className}`}>
      <input
        type="checkbox"
        className="size-4 shrink-0 cursor-pointer appearance-none rounded-[4px] border border-line-strong bg-cream checked:border-0 checked:bg-[url(/icons/checkbox-checked.svg)] checked:bg-cover"
        {...props}
      />
      {label}
    </label>
  );
}
