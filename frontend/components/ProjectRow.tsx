import Link from "next/link";
import { formatShortDate } from "../services/dates";
import type { ProjectStatus, Tag } from "../services/projects";
import { StatusBadge } from "./StatusBadge";
import { TagList } from "./Tag";

// Columns of the Figma listing: Proyecto, Cliente (optional), Entrega, Estado, Etiquetas.
const COLUMNS_WITH_CLIENT = "md:grid-cols-[minmax(0,1fr)_200px_120px_130px_150px]";
const COLUMNS_WITHOUT_CLIENT = "md:grid-cols-[minmax(0,1fr)_120px_130px_150px]";

type ProjectRowProps = {
  href: string;
  name: string;
  dueDate: string | null;
  status: ProjectStatus;
  tags: Tag[];
  /** Figma "Show client": hidden inside a client, where every project is theirs. */
  client?: { name: string; href: string };
};

/** A row of a projects listing (Figma "ProjectRow"). */
export function ProjectRow({ href, name, dueDate, status, tags, client }: ProjectRowProps) {
  return (
    <li
      className={`relative flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3 hover:bg-white/60 md:grid ${
        client ? COLUMNS_WITH_CLIENT : COLUMNS_WITHOUT_CLIENT
      }`}
    >
      {/* Stretched link: the whole row opens the project; the client link stays on top. */}
      <Link
        href={href}
        className="w-full text-small-strong text-green after:absolute after:inset-0 after:content-[''] hover:underline md:w-auto"
      >
        {name}
      </Link>
      {client && (
        <Link href={client.href} className="relative text-small text-green hover:underline">
          {client.name}
        </Link>
      )}
      <span className="text-small text-green">{dueDate ? formatShortDate(dueDate) : "Sin fecha"}</span>
      <span>
        <StatusBadge status={status} />
      </span>
      <TagList tags={tags} />
    </li>
  );
}

/** Column titles above the rows; hidden on small screens, where rows stack. */
export function ProjectRowHeader({ showClient = true }: { showClient?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`hidden gap-4 px-4 py-2 text-caption text-secondary md:grid ${
        showClient ? COLUMNS_WITH_CLIENT : COLUMNS_WITHOUT_CLIENT
      }`}
    >
      <span>Proyecto</span>
      {showClient && <span>Cliente</span>}
      <span>Entrega</span>
      <span>Estado</span>
      <span>Etiquetas</span>
    </div>
  );
}
