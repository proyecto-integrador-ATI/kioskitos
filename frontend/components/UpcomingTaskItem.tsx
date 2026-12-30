import { TASK_DRAG_TYPE } from "../services/calendar";
import { formatShortDate, todayIso } from "../services/dates";
import type { UserTask } from "../services/tasks";
import { Icon } from "./Icon";
import { PriorityIndicator } from "./PriorityIndicator";

type UpcomingTaskItemProps = {
  task: UserTask;
  onOpen: () => void;
  /** "Planificar": opens the planning modal for this task, the keyboard way to what dragging does. */
  onPlan?: () => void;
  /** Today as "YYYY-MM-DD", to tell overdue tasks; injectable for tests. */
  today?: string;
};

/**
 * Figma "UpcomingTaskItem": a task of the "Tareas por planificar" list. Clicking it opens
 * the task panel. Dragging it onto the calendar opens the planning modal at that day and time.
 */
export function UpcomingTaskItem({ task, onOpen, onPlan, today = todayIso() }: UpcomingTaskItemProps) {
  const overdue = task.dueDate !== null && task.dueDate < today;

  return (
    <article
      aria-label={task.name}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(TASK_DRAG_TYPE, `${task.projectId}:${task.id}`);
        e.dataTransfer.effectAllowed = "copy";
      }}
      className="relative flex items-start gap-2 rounded-[10px] border border-line bg-white py-3 pr-3 pl-2 hover:border-line-strong"
    >
      <span className="cursor-grab" title="Arrastrá la tarea al calendario">
        <Icon name="grip" size={20} />
      </span>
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
      {onPlan && (
        // Above the stretched button, so it gets its own clicks.
        <button
          type="button"
          onClick={onPlan}
          aria-label={`Planificar ${task.name}`}
          className="relative z-10 shrink-0 rounded-full border border-line-strong px-3 py-1 text-caption-strong text-green hover:bg-selected"
        >
          Planificar
        </button>
      )}
    </article>
  );
}
