import { useId } from "react";
import { PRIORITIES, PRIORITY_LABELS, type TaskPriority } from "../services/tasks";
import { Icon } from "./Icon";
import { PRIORITY_ICONS } from "./PriorityIndicator";

type PriorityPickerProps = {
  value: TaskPriority;
  onChange: (priority: TaskPriority) => void;
  disabled?: boolean;
};

/**
 * Figma "PriorityPicker": the "Prioridad" field of the task forms, a segmented control built on
 * native radios so arrow keys and screen readers work as a radio group.
 */
export function PriorityPicker({ value, onChange, disabled }: PriorityPickerProps) {
  const name = useId();
  return (
    <fieldset className="flex min-w-0 flex-col gap-1" disabled={disabled}>
      <legend className="mb-1 text-small-strong text-green">Prioridad</legend>
      <div className="flex gap-0.5 rounded-[10px] border border-line-strong bg-cream p-[3px]">
        {PRIORITIES.map((priority) => {
          const selected = priority === value;
          const icons = PRIORITY_ICONS[priority];
          return (
            <label
              key={priority}
              className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md py-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[#2563eb] has-[:disabled]:cursor-default has-[:disabled]:opacity-60 ${
                selected ? "bg-green text-small-strong text-cream" : "text-small text-green hover:bg-selected"
              }`}
            >
              <input
                type="radio"
                name={name}
                value={priority}
                checked={selected}
                onChange={() => onChange(priority)}
                className="sr-only"
              />
              <Icon name={selected ? icons.inverse : icons.default} size={16} />
              {PRIORITY_LABELS[priority]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
