"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { STAGE_NAME_MAX_LENGTH } from "../services/projects";
import { controlClass } from "./Field";
import { Icon } from "./Icon";

type StageNamePickerProps = {
  /** Focuses the field on mount, e.g. as the first field of a dialog. */
  autoFocus?: boolean;
  /** Names of the user's existing stage types. */
  available: string[];
  /** Stage types the project already has. They are listed but cannot be picked (one stage per type). */
  unavailable?: string[];
  /** Picked stage type: an existing name or a new one to create. Empty while nothing is picked. */
  value: string;
  onChange: (value: string) => void;
  /** Id of the element describing a validation error, so it is read with the field. */
  errorId?: string;
};

type Option =
  | { kind: "existing"; name: string; disabled: boolean }
  | { kind: "create"; name: string };

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Picks a single stage type: the user filters their existing types by typing, or creates
 * a new one with "Crear «…»". Nothing is saved here; a new type is created with the stage.
 */
export function StageNamePicker({
  autoFocus,
  available,
  unavailable = [],
  value,
  onChange,
  errorId,
}: StageNamePickerProps) {
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  // Follow changes of `value` made by the parent (e.g. a form reset) without an effect.
  // Clearing the value while the user types must keep what they wrote.
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    if (value !== "") setQuery(value);
    else if (sameName(query, lastValue)) setQuery("");
  }

  const term = query.trim();
  const isUnavailable = (name: string) => unavailable.some((u) => sameName(u, name));
  const exact = available.find((name) => sameName(name, term));

  // An unavailable type may not exist yet (a new type in another stage of a project being
  // created). It is listed anyway, so the user sees why it cannot be picked or created.
  const listed = [...available, ...unavailable.filter((u) => !available.some((a) => sameName(a, u)))];
  const options: Option[] = listed
    .filter((name) => name.toLowerCase().includes(term.toLowerCase()))
    .map((name) => ({ kind: "existing" as const, name, disabled: isUnavailable(name) }));
  // Not offered for a type the project already has: the backend would reject it.
  if (term && !exact && !isUnavailable(term)) options.push({ kind: "create", name: term });

  const isNew = value !== "" && !available.some((name) => sameName(name, value));

  function pick(option: Option) {
    if (option.kind === "existing" && option.disabled) return;
    onChange(option.name);
    setQuery(option.name);
    setOpen(false);
  }

  function type(text: string) {
    setQuery(text);
    setOpen(true);
    setActive(0);
    if (value !== "") onChange("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (options.length === 0 ? 0 : (i + step + options.length) % options.length));
    } else if (e.key === "Enter" && open && options[active]) {
      e.preventDefault(); // do not submit the form
      pick(options[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation(); // close only the list, not the dialog around it
      setOpen(false);
    }
  }

  function onBlur() {
    setOpen(false);
    // Typing the exact name of an existing type and leaving the field picks it.
    if (value === "" && exact && !isUnavailable(exact)) {
      onChange(exact);
      setQuery(exact);
    }
  }

  const activeOption = open ? options[active] : undefined;

  return (
    <div className="relative flex flex-col gap-1">
      <label htmlFor={id} className="text-small-strong text-green">
        Tipo de etapa
      </label>
      <div className="relative">
        <input
          id={id}
          autoFocus={autoFocus}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeOption ? `${id}-option-${active}` : undefined}
          aria-invalid={errorId ? true : undefined}
          aria-describedby={errorId}
          autoComplete="off"
          placeholder="Buscá o creá un tipo"
          value={query}
          maxLength={STAGE_NAME_MAX_LENGTH}
          onChange={(e) => type(e.target.value)}
          // Not on focus: the dialog focuses this field when it opens and the list would cover the form.
          onClick={() => setOpen(true)}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          className={`${controlClass} pr-9`}
        />
        <Icon name="chevron-down" size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2" />
      </div>

      {open && options.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Tipos de etapa"
          className="absolute top-full z-10 mt-1 max-h-56 w-full overflow-auto rounded-md border border-line-strong bg-cream py-1 text-small text-green shadow"
        >
          {options.map((option, i) => {
            const disabled = option.kind === "existing" && option.disabled;
            return (
              <li
                key={`${option.kind}-${option.name}`}
                id={`${id}-option-${i}`}
                role="option"
                aria-selected={i === active}
                aria-disabled={disabled || undefined}
                // mousedown instead of click: it runs before the input loses focus.
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(option);
                }}
                onMouseEnter={() => setActive(i)}
                className={`cursor-pointer px-3 py-1.5 ${i === active ? "bg-selected" : ""} ${
                  disabled ? "cursor-not-allowed opacity-50" : ""
                }`}
              >
                {option.kind === "create" ? (
                  `Crear «${option.name}»`
                ) : (
                  <>
                    {option.name}
                    {disabled && " (ya está en el proyecto)"}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {isNew && <p className="text-caption text-secondary">Se va a crear el tipo «{value.trim()}».</p>}
    </div>
  );
}
