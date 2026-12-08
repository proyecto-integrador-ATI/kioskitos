import Link from "next/link";

// Columns of the Figma listing: Cliente, Rubro, Contacto, Email, Teléfono.
// The fixed tracks need 700 px plus gaps and padding, so the grid only starts once the content
// area (AppShell's @container) is 1024 px wide; below that the row wraps.
const COLUMNS = "@5xl:grid-cols-[minmax(0,1fr)_180px_180px_220px_120px]";
const EMPTY_VALUE = "—";

type ClientRowProps = {
  href: string;
  name: string;
  industry: string | null;
  contact: { name: string; email: string; phone: string } | null;
};

/** A row of the clients listing (Figma "ClientRow"); the whole row opens the client. */
export function ClientRow({ href, name, industry, contact }: ClientRowProps) {
  return (
    <li
      className={`relative flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-3 text-small hover:bg-white/60 @5xl:grid @5xl:gap-4 ${COLUMNS}`}
    >
      <Link
        href={href}
        className="w-full text-small-strong text-green after:absolute after:inset-0 after:content-[''] hover:underline @5xl:w-auto"
      >
        {name}
      </Link>
      <span className="text-secondary">{industry ?? EMPTY_VALUE}</span>
      <span className="text-green">{contact?.name ?? EMPTY_VALUE}</span>
      <span className="break-all text-green">{contact?.email ?? EMPTY_VALUE}</span>
      <span className="text-green">{contact?.phone ?? EMPTY_VALUE}</span>
    </li>
  );
}

/** Column titles above the rows; hidden while the rows wrap. */
export function ClientRowHeader() {
  return (
    <div aria-hidden="true" className={`hidden gap-4 px-4 py-2 text-caption text-secondary @5xl:grid ${COLUMNS}`}>
      <span>Cliente</span>
      <span>Rubro</span>
      <span>Contacto</span>
      <span>Email</span>
      <span>Teléfono</span>
    </div>
  );
}
