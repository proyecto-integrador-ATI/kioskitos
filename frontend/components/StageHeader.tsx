import Link from "next/link";
import type { ProjectStatus } from "../services/projects";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { StatusBadge } from "./StatusBadge";

type StageHeaderProps = {
  name: string;
  status: ProjectStatus;
  /** "24 h estimadas · Entrega 10 dic". */
  meta?: string;
  /** Page of the stage, linked from its name. */
  href?: string;
  /** Collapsible header: the chevron shows or hides the stage tasks. */
  expanded?: boolean;
  onToggle?: () => void;
  /** "+ Tarea": creates a task in this stage. */
  onAddTask?: () => void;
};

/** Collapsible header of a stage (Figma "StageHeader"). */
export function StageHeader({ name, status, meta, href, expanded = true, onToggle, onAddTask }: StageHeaderProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md bg-ash px-4 py-3">
      {onToggle && (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={`${expanded ? "Plegar" : "Desplegar"} la etapa ${name}`}
          className="rounded-md p-0.5 hover:bg-selected"
        >
          <Icon name="chevron-down" size={16} className={`transition-transform ${expanded ? "" : "-rotate-90"}`} />
        </button>
      )}
      <h3 className="text-small-strong whitespace-nowrap text-green">
        {href ? (
          <Link href={href} className="hover:underline">
            {name}
          </Link>
        ) : (
          name
        )}
      </h3>
      <StatusBadge status={status} />
      <p className="min-w-0 flex-1 text-caption text-secondary">{meta}</p>
      {onAddTask && (
        <Button variant="ghost" icon="plus" onClick={onAddTask} aria-label={`Nueva tarea en ${name}`}>
          Tarea
        </Button>
      )}
    </div>
  );
}
