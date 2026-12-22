"use client";

import { useState } from "react";
import type { CalendarEvent } from "../services/events";
import { minutesToTime, suggestedDraft, type PlanningDraft } from "../services/plannings";
import type { UserTask } from "../services/tasks";
import type { EventFormTimes } from "./EventForm";
import { NewEventModal } from "./NewEventModal";
import { PlanTaskModal } from "./PlanTaskModal";
import { taskOptionKey } from "./PlanningForm";
import { SegmentedControl } from "./SegmentedControl";

export type AgendaKind = "event" | "task";

/** Where the user wants to add something: a day ("YYYY-MM-DD") and a start in minutes, or null for the whole day. */
export type AgendaSlot = { date: string; startMinutes: number | null };

/** How the agenda modal opens: its type, the slot picked on the calendar and the task dragged onto it. */
export type AgendaStart = { kind: AgendaKind; slot?: AgendaSlot; task?: UserTask };

type AddToAgendaModalProps = {
  start: AgendaStart;
  onClose: () => void;
  /** An event was created (or its sync status changed). */
  onEventSaved: (event: CalendarEvent) => void;
  /** A planning block was added. */
  onPlanned: () => void;
  /** The chosen task no longer exists: the lists behind must reload. */
  onGone?: () => void;
};

/** The event form starts at the slot, one hour long, or as an all-day event for a day of the month view. */
function eventTimes(slot?: AgendaSlot): EventFormTimes | undefined {
  if (!slot) return undefined;
  if (slot.startMinutes === null) return "allDay";
  return { startTime: minutesToTime(slot.startMinutes), endTime: minutesToTime(slot.startMinutes + 60) };
}

/**
 * A block lasts the dragged task's estimated hours (one hour without them). A day without a time
 * gives an all-day block.
 */
function planningDraft(slot?: AgendaSlot, task?: UserTask): PlanningDraft | undefined {
  if (!slot) return undefined;
  if (slot.startMinutes === null) return { date: slot.date, startTime: "", endTime: "" };
  return suggestedDraft(slot.date, slot.startMinutes, task?.estimatedHours);
}

/**
 * "Agregar a la agenda": one modal for an event or a task planning, with an "Evento / Tarea"
 * switch on top, as in Google Calendar. Switching keeps the day and time picked on the calendar.
 */
export function AddToAgendaModal({ start, onClose, onEventSaved, onPlanned, onGone }: AddToAgendaModalProps) {
  const [kind, setKind] = useState<AgendaKind>(start.kind);

  const typePicker = (
    <SegmentedControl
      label="Tipo"
      value={kind}
      onChange={setKind}
      options={[
        { value: "event", label: "Evento" },
        { value: "task", label: "Tarea" },
      ]}
    />
  );

  if (kind === "event") {
    return (
      <NewEventModal
        suggestedDate={start.slot?.date}
        suggestedTimes={eventTimes(start.slot)}
        typePicker={typePicker}
        onClose={onClose}
        onSaved={onEventSaved}
      />
    );
  }

  return (
    <PlanTaskModal
      initial={planningDraft(start.slot, start.task)}
      initialTaskKey={start.task ? taskOptionKey(start.task.projectId, start.task.id) : undefined}
      typePicker={typePicker}
      onClose={onClose}
      onSaved={onPlanned}
      onGone={onGone}
    />
  );
}
