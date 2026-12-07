import Link from "next/link";
import { Fragment, type ReactNode } from "react";

export type Crumb = { label: string; href?: string };

/** Route above the title: "Clientes  /  Luna Café". The last crumb is the current page. */
export function Breadcrumb({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Ruta" className="text-caption text-secondary">
      <ol className="flex flex-wrap items-center gap-2">
        {items.map((item, i) => (
          <Fragment key={`${item.label}-${i}`}>
            {i > 0 && (
              <li aria-hidden="true" className="px-0.5">
                /
              </li>
            )}
            <li>
              {item.href ? (
                <Link href={item.href} className="hover:text-green hover:underline">
                  {item.label}
                </Link>
              ) : (
                <span aria-current="page">{item.label}</span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

type PageHeaderProps = {
  title: ReactNode;
  breadcrumb?: Crumb[];
  /** Next to the title, e.g. a StatusBadge. */
  badge?: ReactNode;
  /** Buttons at the right of the title. */
  actions?: ReactNode;
  /** Line below the title, e.g. "Luna Café · Entrega: 22 dic 2026". */
  subtitle?: ReactNode;
};

/** "Encabezado" of the Figma screens. */
export function PageHeader({ title, breadcrumb, badge, actions, subtitle }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-2">
      {breadcrumb && <Breadcrumb items={breadcrumb} />}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        <h1 className="min-w-0 text-header2 break-words text-green">{title}</h1>
        {badge}
        {actions && <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{actions}</div>}
      </div>
      {subtitle && <div className="text-small text-secondary">{subtitle}</div>}
    </header>
  );
}

/** Title of a section inside a screen, e.g. "Tareas sin finalizar". */
export function SectionTitle({ id, children, action }: { id?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <h2 id={id} className="min-w-0 flex-1 text-special-header text-green">
        {children}
      </h2>
      {action}
    </div>
  );
}
