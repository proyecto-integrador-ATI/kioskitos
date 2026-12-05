import type { ReactNode } from "react";
import { Sidebar, type SidebarSection } from "./Sidebar";

type AppShellProps = {
  /** Section highlighted in the sidebar. */
  active?: SidebarSection;
  /** Side panel shown at the right while the content stays visible (e.g. TaskPanel). */
  panel?: ReactNode;
  children: ReactNode;
};

/** Layout of every signed-in screen: sidebar, content (48/32 px padding) and an optional panel. */
export function AppShell({ active, panel, children }: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-1 flex-col bg-cream md:flex-row">
      <Sidebar active={active} />
      <main className="flex min-w-0 flex-1 flex-col gap-8 px-6 py-8 md:px-12">{children}</main>
      {panel}
    </div>
  );
}
