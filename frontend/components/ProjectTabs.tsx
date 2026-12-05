"use client";

/** Tabs of a project. Presupuesto and Acuerdo are added here later. */
export type ProjectTab = "Etapas y tareas" | "Información";

const TABS: ProjectTab[] = ["Etapas y tareas", "Información"];

export const tabPanelId = (tab: ProjectTab) => `project-tab-${TABS.indexOf(tab)}`;

/** Figma "ProjectTabs". */
export function ProjectTabs({ active, onChange }: { active: ProjectTab; onChange: (tab: ProjectTab) => void }) {
  return (
    <div role="tablist" aria-label="Secciones del proyecto" className="flex gap-6 border-b border-line">
      {TABS.map((tab) => {
        const selected = tab === active;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={tabPanelId(tab)}
            onClick={() => onChange(tab)}
            className={`-mb-px py-3 whitespace-nowrap ${
              selected
                ? "border-b-2 border-green text-small-strong text-green"
                : "text-small text-secondary hover:text-green"
            }`}
          >
            {tab}
          </button>
        );
      })}
    </div>
  );
}
