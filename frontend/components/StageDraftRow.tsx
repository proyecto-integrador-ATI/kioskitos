import { Button } from "./Button";

type StageDraftRowProps = {
  /** Position in the project, starting at 1. */
  position: number;
  name: string;
  /** "10 h estimadas · Entrega 1 dic". */
  meta?: string;
  description?: string;
  onEdit: () => void;
  onRemove: () => void;
};

/** A stage added in the project form, before saving it (Figma "StageDraftRow"). */
export function StageDraftRow({ position, name, meta, description, onEdit, onRemove }: StageDraftRowProps) {
  return (
    <li className="flex items-center gap-2 rounded-md border border-line px-4 py-2">
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-small-strong text-green">
          {position}. {name}
        </p>
        {meta && <p className="text-caption text-secondary">{meta}</p>}
        {description && <p className="line-clamp-2 text-caption whitespace-pre-line text-secondary">{description}</p>}
      </div>
      <Button variant="ghost" onClick={onEdit} aria-label={`Editar la etapa ${name}`}>
        Editar
      </Button>
      <Button variant="ghost" onClick={onRemove} aria-label={`Quitar la etapa ${name}`}>
        Quitar
      </Button>
    </li>
  );
}
