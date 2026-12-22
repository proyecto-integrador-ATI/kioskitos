"use client";

import { Tabs, tabPanelId as panelId } from "./Tabs";

/** Tabs of a project. Presupuesto and Acuerdo are added here later. */
export type ProjectTab = "Resumen" | "Etapas y tareas" | "Eventos" | "Información";

const TABS: ProjectTab[] = ["Resumen", "Etapas y tareas", "Eventos", "Información"];

export const tabPanelId = (tab: ProjectTab) => panelId("project", TABS, tab);

export function ProjectTabs({ active, onChange }: { active: ProjectTab; onChange: (tab: ProjectTab) => void }) {
  return <Tabs tabs={TABS} active={active} onChange={onChange} label="Secciones del proyecto" idPrefix="project" />;
}
