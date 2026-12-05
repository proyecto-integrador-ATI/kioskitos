"use client";

import { useId, useState } from "react";
import { Button } from "./Button";
import { Checkbox } from "./Checkbox";
import { TextInput } from "./Field";

type TagSelectorProps = {
  /** Names of the user's existing tags. */
  available: string[];
  /** Selected tag names (existing or new). */
  value: string[];
  onChange: (value: string[]) => void;
};

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** "Etiquetas (opcional)" of the forms: picks existing tags or creates new ones. */
export function TagSelector({ available, value, onChange }: TagSelectorProps) {
  const id = useId();
  const [newTag, setNewTag] = useState("");

  const isSelected = (name: string) => value.some((v) => sameName(v, name));

  function toggle(name: string) {
    onChange(isSelected(name) ? value.filter((v) => !sameName(v, name)) : [...value, name]);
  }

  function add() {
    const name = newTag.trim();
    if (name && !isSelected(name)) {
      // Reuse the existing spelling if the tag already exists ("web" → "Web").
      onChange([...value, available.find((a) => sameName(a, name)) ?? name]);
    }
    setNewTag("");
  }

  const newOnes = value.filter((v) => !available.some((a) => sameName(a, v)));
  const all = [...available, ...newOnes];

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-small-strong text-green">Etiquetas (opcional)</legend>

      {all.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {all.map((name) => (
            <Checkbox key={name} label={name} checked={isSelected(name)} onChange={() => toggle(name)} />
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <label htmlFor={`${id}-new`} className="sr-only">
          Nueva etiqueta
        </label>
        <TextInput
          id={`${id}-new`}
          value={newTag}
          maxLength={50}
          placeholder="Buscá o creá una etiqueta"
          onChange={(e) => setNewTag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault(); // do not submit the form
              add();
            }
          }}
        />
        <Button variant="secondary" onClick={add}>
          Agregar
        </Button>
      </div>
    </fieldset>
  );
}
