/** A user tag (Figma "Tag"). */
export function Tag({ label }: { label: string }) {
  return (
    <span className="inline-flex shrink-0 rounded-md bg-ash px-2 py-1 text-caption whitespace-nowrap text-green">
      {label}
    </span>
  );
}

/** A row of tags; renders nothing when there are none. */
export function TagList({ tags, label = "Etiquetas" }: { tags: { id: string; name: string }[]; label?: string }) {
  if (tags.length === 0) return null;
  return (
    <ul aria-label={label} className="flex flex-wrap gap-1">
      {tags.map((tag) => (
        <li key={tag.id}>
          <Tag label={tag.name} />
        </li>
      ))}
    </ul>
  );
}
