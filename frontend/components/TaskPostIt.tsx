import Image from "next/image";
import Link from "next/link";
import type { ProjectStatus } from "../services/projects";
import type { TaskPriority } from "../services/tasks";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { PriorityIndicator } from "./PriorityIndicator";
import { StatusBadge } from "./StatusBadge";

/** Figma "State" of the post-it; "overdue" is set from the task's due date. */
type PostItState = "default" | "selected";

/** Figma "Size": large on "Hoy", small inside the stages of a project. */
type PostItSize = "large" | "small";

// Slight tilts like the Figma screens, picked by position so they stay stable between renders.
const TILTS = [-1, 1.5, -0.5, 1, -1.5, 0.5];

const SIZES: Record<PostItSize, string> = {
  large: "h-[216px] w-[216px] p-4",
  small: "h-[132px] w-[200px] p-3",
};

type TaskPostItProps = {
  name: string;
  /** Second line: "Cliente · Proyecto" on Hoy, hours and deliverable inside a stage. */
  context: string;
  /** "Venció el 1 dic", "Hoy", "Mañana", "8 dic" or "Sin fecha". */
  due: string;
  overdue?: boolean;
  status: ProjectStatus;
  priority: TaskPriority;
  state?: PostItState;
  size?: PostItSize;
  /** Position in its list, used for the tilt. */
  index?: number;
  /** Opens the task (TaskPanel). Without it the name links to `href`. */
  onOpen?: () => void;
  href?: string;
  /** Changes the status from the badge menu. */
  onStatusChange: (status: ProjectStatus) => void;
  statusDisabled?: boolean;
};

/** A task drawn as a post-it (Figma "TaskPostIt"). Clicking it opens the task. */
export function TaskPostIt({
  name,
  context,
  due,
  overdue = false,
  status,
  priority,
  state = "default",
  size = "large",
  index = 0,
  onOpen,
  href,
  onStatusChange,
  statusDisabled,
}: TaskPostItProps) {
  const paper = overdue ? "overdue" : state;
  const sizeName = size === "large" ? "large" : "small";
  // Stretched link: the name covers the whole note, while the badge stays clickable above it.
  const nameClass = `text-left text-green after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-[#2563eb] ${
    size === "large" ? "text-special-header" : "text-small-strong"
  }`;

  return (
    <div className="shrink-0" style={{ transform: `rotate(${TILTS[index % TILTS.length]}deg)` }}>
      <article
        className={`relative flex flex-col items-start justify-between gap-2 transition-transform hover:-translate-y-0.5 ${SIZES[size]}`}
      >
        <Image
          src={`/postit/${paper}-${sizeName}.svg`}
          alt=""
          fill
          className="pointer-events-none select-none"
        />
        <div className={`relative flex w-full flex-col overflow-hidden ${size === "large" ? "gap-2" : "gap-1"}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="flex min-w-0 items-center gap-1 text-caption-strong text-green">
              {overdue && <Icon name="alert" size={14} />}
              {due}
            </p>
            <PriorityIndicator priority={priority} size="compact" />
          </div>
          {onOpen ? (
            <button type="button" onClick={onOpen} aria-pressed={state === "selected"} className={nameClass}>
              {name}
            </button>
          ) : (
            <Link href={href ?? "#"} className={nameClass}>
              {name}
            </Link>
          )}
          <p className="line-clamp-2 text-caption text-secondary">{context}</p>
        </div>
        <div className="relative z-10">
          <StatusBadge
            editable
            status={status}
            label={`Estado de ${name}`}
            onChange={onStatusChange}
            disabled={statusDisabled}
          />
        </div>
      </article>
    </div>
  );
}

type EmptyPostItProps = {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
};

/** Figma "State=Empty": an empty post-it that invites to create the first task. */
export function EmptyPostIt({ title, description, actionLabel, onAction }: EmptyPostItProps) {
  return (
    <div className="shrink-0" style={{ transform: `rotate(${TILTS[0]}deg)` }}>
      <div className={`relative flex flex-col items-start justify-between gap-2 ${SIZES.large}`}>
        <Image src="/postit/default-large.svg" alt="" fill className="pointer-events-none select-none" />
        <div className="relative flex flex-col gap-2">
          <p className="text-special-header text-green">{title}</p>
          <p className="text-caption text-secondary">{description}</p>
        </div>
        <Button variant="secondary" onClick={onAction} className="relative">
          {actionLabel}
        </Button>
      </div>
    </div>
  );
}
