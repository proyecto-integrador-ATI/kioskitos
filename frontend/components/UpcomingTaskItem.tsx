import { formatShortDate, todayIso } from "../services/dates";
import type { UserTask } from "../services/tasks";
import { Icon } from "./Icon";
import { PriorityIndicator } from "./PriorityIndicator";

type UpcomingTaskItemProps = {
  task: UserTask;
  onOpen: () => void;
  /** Today as "YYYY-MM-DD", to tell overdue tasks; injectable for tests. */
  today?: string;
};

/**
 * Figma "UpcomingTaskItem": an unplanned task of the "Próximas tareas" list. Clicking it opens
 * the task panel. The grip is only a visual cue for now: dragging it onto the calendar to plan
 * the task comes with "Planificar tarea" (KSK-53).
 */
export function UpcomingTaskItem({ task, onOpen, today = todayIso() }: UpcomingTaskItemProps) {
  const overdue = task.dueDate !== null && task.dueDate < today;

  return (
    <article
      aria-label={task.name}
      className="relative flex items-start gap-2 rounded-[10px] border border-line bg-white py-3 pr-3 pl-2 hover:border-line-strong"
    >
      <Icon name="grip" size={20} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {/* Stretched button: the whole card opens the task. */}
        <button
          type="button"
          onClick={onOpen}
          className="truncate text-left text-small-strong text-green after:absolute after:inset-0 after:rounded-[10px] after:content-[''] focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-[#2563eb]"
        >
          {task.name}
        </button>
        <p className="truncate text-caption text-secondary">
          {task.clientName} · {task.projectName}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <PriorityIndicator priority={task.priority} />
          {task.dueDate === null ? (
            <span className="text-caption text-secondary">Sin fecha de entrega</span>
          ) : overdue ? (
            <span className="flex items-center gap-1 text-caption-strong text-green">
              <Icon name="alert" size={14} />
              Venció el {formatShortDate(task.dueDate)}
            </span>
          ) : (
            <span className="text-caption text-secondary">Entrega: {formatShortDate(task.dueDate)}</span>
          )}
        </div>
      </div>
    </article>
  );
}
