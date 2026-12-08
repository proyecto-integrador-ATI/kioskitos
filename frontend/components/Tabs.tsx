"use client";

type TabsProps<T extends string> = {
  tabs: readonly T[];
  active: T;
  onChange: (tab: T) => void;
  /** Accessible name of the tab list, e.g. "Secciones del proyecto". */
  label: string;
  /** Prefix of the panel ids; use tabPanelId to give the panel the matching id. */
  idPrefix: string;
};

export const tabPanelId = <T extends string>(idPrefix: string, tabs: readonly T[], tab: T) =>
  `${idPrefix}-tab-${tabs.indexOf(tab)}`;

/** Figma "ProjectTabs": a row of tabs underlined by the selected one. */
export function Tabs<T extends string>({ tabs, active, onChange, label, idPrefix }: TabsProps<T>) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-6 border-b border-line">
      {tabs.map((tab) => {
        const selected = tab === active;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={tabPanelId(idPrefix, tabs, tab)}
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
