export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  /** For an option that is shown but not available yet (e.g. "Tablero" until KSK-51). */
  disabled?: boolean;
};

type SegmentedControlProps<T extends string> = {
  /** Accessible name of the group, e.g. "Vista". */
  label: string;
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
};

/**
 * Figma "SegmentedControl": a pill with two or more options, one selected. Each option is a
 * toggle button (aria-pressed), the usual pattern for switching views.
 */
export function SegmentedControl<T extends string>({ label, options, value, onChange }: SegmentedControlProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex w-fit gap-0.5 rounded-full border border-line-strong bg-white p-[3px]">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={`rounded-full px-4 py-2 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60 ${
              selected ? "bg-green text-small-strong text-cream" : "text-small text-green enabled:hover:bg-selected"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
