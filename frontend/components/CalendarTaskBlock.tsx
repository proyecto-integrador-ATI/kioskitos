import type { CSSProperties } from "react";
import { formatAllDayDates, formatTime, formatTimeRange, isMultiDaySpan, type TimeSpan } from "../services/calendar";
import { STATUS_LABELS, type ProjectStatus } from "../services/projects";
import type { UserTask } from "../services/tasks";

/** Color of the left stripe: the StatusBadge palette. Never the only cue, see the aria-label. */
const STRIPES: Record<ProjectStatus, string> = {
  Planning: "bg-blue/45",
  InProgress: "bg-yellow",
  Blocked: "bg-red",
  InReview: "bg-blue",
  Finished: "bg-light-green",
  Discarded: "bg-line-strong",
};

type CalendarTaskBlockProps = {
  /** One planning block of a task: plannedStart and plannedEnd are set. */
  task: UserTask;
  /** "timed" fills its slot in the week grid; "compact" is one line, for the "all day" row and month cells. */
  format?: "timed" | "compact";
  /** Writes the status as text; Figma turns it on for blocks of 2 h or more. */
  showStatus?: boolean;
  onOpen: () => void;
  className?: string;
  style?: CSSProperties;
};

/** The planned slot as local dates. */
export const plannedSpan = (task: UserTask): TimeSpan => ({
  start: new Date(task.plannedStart!),
  end: new Date(task.plannedEnd!),
});

/** Second line: client and stage, or client and project for tasks without a named stage. */
const taskContext = (task: UserTask) => `${task.clientName} · ${task.stageName ?? task.projectName}`;

/**
 * Figma "CalendarTaskBlock": a planning block of a Kioskitos task in the planning calendar. It is
 * a button that opens the block's summary; its name for screen readers carries the status and the times, so
 * the stripe color is never the only way to tell them.
 */
export function CalendarTaskBlock({
  task,
  format = "timed",
  showStatus = false,
  onOpen,
  className = "",
  style,
}: CalendarTaskBlockProps) {
  const span = plannedSpan(task);
  // All-day blocks are UTC midnights: their dates matter, not their times.
  const times = task.isAllDay
    ? `todo el día, ${formatAllDayDates(task.plannedStart!, task.plannedEnd!)}`
    : formatTimeRange(span);
  const status = STATUS_LABELS[task.status];
  const discarded = task.status === "Discarded";
  const textColor = discarded ? "text-secondary line-through" : "text-green";

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${task.name}, ${status}, ${times.replace("–", " a ")}`}
      title={`${task.name} · ${times}`}
      style={style}
      className={`flex overflow-hidden rounded-md border border-line-strong bg-white text-left shadow-[0_1px_2px_0_#2666521f] hover:bg-cream ${
        format === "compact" ? "h-6" : "h-full"
      } ${className}`}
    >
      <span aria-hidden="true" className={`w-1 shrink-0 self-stretch ${STRIPES[task.status]}`} />
      {format === "compact" ? (
        <span className="flex min-w-0 flex-1 items-center gap-1 px-2">
          {/* A bar over several days says when it starts, as Google Calendar does. */}
          {!task.isAllDay && isMultiDaySpan(span) && <span className="shrink-0 text-caption text-secondary">{formatTime(span.start)}</span>}
          <span className={`truncate text-caption-strong ${textColor}`}>{task.name}</span>
        </span>
      ) : (
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 overflow-hidden px-2 pt-1.5 pb-1">
          <span className="truncate text-caption text-secondary">{times}</span>
          <span className={`text-small-strong break-words ${textColor}`}>{task.name}</span>
          <span className="truncate text-caption text-secondary">{taskContext(task)}</span>
          {showStatus && <span className="truncate text-caption-strong text-secondary">{status}</span>}
        </span>
      )}
    </button>
  );
}
