import Link from "next/link";
import { Icon, type IconName } from "./Icon";
import { Logo } from "./Logo";

/** Figma Sidebar "Active" variants. Tiempo and Antecedentes are added when they exist. */
export type SidebarSection = "Hoy" | "Planificación" | "Proyectos" | "Clientes" | "Mi cuenta";

type NavItemProps = {
  href: string;
  icon: IconName;
  label: SidebarSection;
  selected: boolean;
};

/** Figma "NavItem": an item of the sidebar, in its Default or Selected state. */
export function NavItem({ href, icon, label, selected }: NavItemProps) {
  return (
    <Link
      href={href}
      aria-current={selected ? "page" : undefined}
      className={`flex min-h-10 shrink-0 items-center gap-3 rounded-md px-3 py-2 whitespace-nowrap text-green transition-colors ${
        selected ? "bg-selected text-small-strong" : "text-small hover:bg-selected/60"
      }`}
    >
      <Icon name={icon} />
      {label}
    </Link>
  );
}

const MAIN_ITEMS: { href: string; icon: IconName; label: SidebarSection }[] = [
  { href: "/home", icon: "sun", label: "Hoy" },
  { href: "/planning", icon: "calendar", label: "Planificación" },
  { href: "/projects", icon: "folder", label: "Proyectos" },
  { href: "/clients", icon: "users", label: "Clientes" },
];

/** Main navigation. On small screens it becomes a bar at the top. */
export function Sidebar({ active }: { active?: SidebarSection }) {
  return (
    <nav
      aria-label="Navegación principal"
      className="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-4 bg-ash px-4 py-4 md:sticky md:top-0 md:h-screen md:w-60 md:flex-col md:flex-nowrap md:items-stretch md:gap-6 md:py-6"
    >
      <Link href="/home" className="w-full px-3 md:w-fit" aria-label="Kioskitos, ir a Hoy">
        <Logo height={48} />
      </Link>
      <ul className="flex gap-1 md:flex-col">
        {MAIN_ITEMS.map((item) => (
          <li key={item.href}>
            <NavItem {...item} selected={active === item.label} />
          </li>
        ))}
      </ul>
      {/* At the bottom of the sidebar on wide screens. */}
      <div className="md:mt-auto">
        <NavItem href="/profile" icon="user" label="Mi cuenta" selected={active === "Mi cuenta"} />
      </div>
    </nav>
  );
}
