"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { formatLongDate } from "../services/dates";
import { formatEventDates, LINK_TYPE_LABELS, type CalendarEvent } from "../services/events";
import type { UserTask } from "../services/tasks";
import { Button, ButtonLink } from "./Button";
import { DeleteEventButton } from "./DeleteEventButton";
import { EditEventModal } from "./EditEventModal";
import { EventSyncBadge } from "./EventSyncStatus";
import { Modal, ModalActions } from "./Modal";
import { PlanTaskModal } from "./PlanTaskModal";
import { PriorityIndicator } from "./PriorityIndicator";
import { RemovePlanningButton } from "./RemovePlanningButton";
import { StatusBadge } from "./StatusBadge";

const titleClass = "text-left underline-offset-4 hover:underline focus-visible:underline";

function SummaryRows({ children }: { children: ReactNode }) {
  return <dl className="flex flex-col gap-3 text-small">{children}</dl>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <dt className="w-24 shrink-0 text-secondary">{label}</dt>
      <dd className="min-w-0 text-green">{children}</dd>
    </div>
  );
}

type TaskBlockSummaryProps = {
  /** A calendar item of a task: one of its planning blocks. */
  task: UserTask;
  onClose: () => void;
  /** Opens the full task (the TaskPanel). */
  onOpenTask: () => void;
  /** The block was moved or removed, or turned out to be gone: the calendar must reload. */
  onChanged: () => void;
};

/**
 * Summary of a planning block, the first thing shown when it is selected on the calendar, as in
 * Google Calendar. Its title opens the full task; from here the block can be moved or removed.
 */
export function TaskBlockSummary({ task, onClose, onOpenTask, onChanged }: TaskBlockSummaryProps) {
  const [moving, setMoving] = useState(false);
  const planning = {
    id: task.planningId!,
    startsAt: task.plannedStart!,
    endsAt: task.plannedEnd!,
    isAllDay: task.isAllDay,
  };

  if (moving) {
    return (
      <PlanTaskModal
        task={{ projectId: task.projectId, taskId: task.id, name: task.name }}
        planning={planning}
        onClose={() => setMoving(false)}
        onSaved={() => {
          onChanged();
          onClose();
        }}
        onGone={onChanged}
      />
    );
  }

  return (
    <Modal
      title={
        <button type="button" onClick={onOpenTask} className={titleClass} title="Ver la tarea completa">
          {task.name}
        </button>
      }
      onClose={onClose}
    >
      <SummaryRows>
        <Row label="Cuándo">{formatEventDates(planning)}</Row>
        <Row label="Cliente">{`${task.clientName} · ${task.projectName}`}</Row>
        <Row label="Estado">
          <StatusBadge status={task.status} />
        </Row>
        <Row label="Prioridad">
          <PriorityIndicator priority={task.priority} />
        </Row>
        <Row label="Entrega">{task.dueDate ? formatLongDate(task.dueDate) : "Sin fecha"}</Row>
      </SummaryRows>
      <p className="text-caption text-secondary">Planificado en Kioskitos: no está en Google Calendar.</p>
      <ModalActions>
        <RemovePlanningButton
          projectId={task.projectId}
          taskId={task.id}
          planningId={planning.id}
          onRemoved={() => {
            onChanged();
            onClose();
          }}
        />
        <Button variant="secondary" onClick={() => setMoving(true)}>
          Mover
        </Button>
        <Button onClick={onOpenTask}>Ver tarea</Button>
      </ModalActions>
    </Modal>
  );
}

type EventSummaryProps = {
  event: CalendarEvent;
  onClose: () => void;
  /** The event was edited or deleted: the calendar must reload. */
  onChanged: () => void;
};

/** Summary of an event selected on the calendar. Its title opens the event page. */
export function EventSummary({ event, onClose, onChanged }: EventSummaryProps) {
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <EditEventModal
        event={event}
        onClose={() => setEditing(false)}
        onSaved={() => {
          onChanged();
          onClose();
        }}
      />
    );
  }

  const link = event.link;
  return (
    <Modal
      title={
        <Link href={`/events/${event.id}`} className={titleClass} title="Ver el evento completo">
          {event.title}
        </Link>
      }
      onClose={onClose}
    >
      <SummaryRows>
        <Row label="Cuándo">{formatEventDates(event)}</Row>
        <Row label="Vínculo">{link ? `${LINK_TYPE_LABELS[link.type]}: ${link.name ?? "—"}` : "Sin vínculo"}</Row>
        <Row label="Google">
          <EventSyncBadge status={event.syncStatus} />
        </Row>
      </SummaryRows>
      <ModalActions>
        <DeleteEventButton
          eventId={event.id}
          eventTitle={event.title}
          inGoogle={event.googleEventId !== null}
          onDeleted={() => {
            onChanged();
            onClose();
          }}
        />
        <Button variant="secondary" onClick={() => setEditing(true)}>
          Editar
        </Button>
        <ButtonLink href={`/events/${event.id}`}>Ver evento</ButtonLink>
      </ModalActions>
    </Modal>
  );
}
