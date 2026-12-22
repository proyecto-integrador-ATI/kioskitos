import type { DragEvent } from "react";
import { TASK_DRAG_TYPE } from "../services/calendar";

/** Lets a task from "Tareas por planificar" be dropped here; anything else keeps the browser's default. */
export function allowTaskDrop(e: DragEvent) {
  if (!Array.from(e.dataTransfer.types).includes(TASK_DRAG_TYPE)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
}

/** The dropped task's "projectId:taskId", or null when what was dropped is not a task. */
export function droppedTaskKey(e: DragEvent): string | null {
  const key = e.dataTransfer.getData(TASK_DRAG_TYPE);
  if (!key) return null;
  e.preventDefault();
  return key;
}
