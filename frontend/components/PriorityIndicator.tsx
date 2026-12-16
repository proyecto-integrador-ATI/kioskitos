import { PRIORITY_LABELS, type TaskPriority } from "../services/tasks";
import { Icon, type IconName } from "./Icon";

export const PRIORITY_ICONS: Record<TaskPriority, { default: IconName; inverse: IconName }> = {
  Low: { default: "chevron-down", inverse: "chevron-down-inverse" },
  Medium: { default: "equal", inverse: "equal-inverse" },
  High: { default: "chevrons-up", inverse: "chevrons-up-inverse" },
};

type PriorityIndicatorProps = {
  priority: TaskPriority;
  /** "compact" shows only "Alta"; screen readers still hear "Prioridad alta". */
  size?: "normal" | "compact";
  className?: string;
};

/**
 * Figma "PriorityIndicator": icon + text in an outline pill. Never color only, because the
 * post-it color already means the status.
 */
export function PriorityIndicator({ priority, size = "normal", className = "" }: PriorityIndicatorProps) {
  const label = PRIORITY_LABELS[priority];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-line-strong py-[3px] whitespace-nowrap text-green ${
        size === "compact" ? "pr-2 pl-1.5" : "px-2"
      } ${priority === "High" ? "text-caption-strong" : "text-caption"} ${className}`}
    >
      <Icon name={PRIORITY_ICONS[priority].default} size={14} />
      {size === "compact" ? (
        <span>
          <span className="sr-only">Prioridad </span>
          {label}
        </span>
      ) : (
        `Prioridad ${label.toLowerCase()}`
      )}
    </span>
  );
}
