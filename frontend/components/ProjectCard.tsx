import Link from "next/link";
import { formatShortDate } from "../services/dates";
import type { ProjectStatus } from "../services/projects";
import { StatusBadge } from "./StatusBadge";

type ProjectCardProps = {
  href: string;
  name: string;
  client: string;
  status: ProjectStatus;
  dueDate: string | null;
};

/** Shortcut to a project in progress (Figma "ProjectCard"). */
export function ProjectCard({ href, name, client, status, dueDate }: ProjectCardProps) {
  return (
    <Link
      href={href}
      className="flex min-w-0 flex-1 flex-col gap-4 rounded-[10px] border border-line bg-cream p-4 transition-colors hover:bg-white"
    >
      <span className="flex flex-col gap-1">
        <span className="text-small-strong text-green">{name}</span>
        <span className="text-caption text-secondary">{client}</span>
      </span>
      <span className="flex items-center justify-between gap-2">
        <StatusBadge status={status} />
        <span className="text-caption text-secondary">
          {dueDate ? `Entrega: ${formatShortDate(dueDate)}` : "Sin fecha"}
        </span>
      </span>
    </Link>
  );
}
