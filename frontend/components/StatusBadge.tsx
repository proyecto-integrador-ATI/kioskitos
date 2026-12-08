import Image from "next/image";
import type { ChangeEvent } from "react";
import { STATUS_LABELS, type ProjectStatus } from "../services/projects";

const STATUSES = Object.keys(STATUS_LABELS) as ProjectStatus[];

// Colors of each Figma "Status" variant: background, text and the chevron asset.
// Planning, Blocked, InReview and Finished use darker/softer variants of the brand colors so the
// 12 px label keeps a 4.5:1 contrast.
const VARIANTS: Record<ProjectStatus, { className: string; chevron: string }> = {
  Planning: { className: "bg-ash text-blue-strong", chevron: "blue" },
  InProgress: { className: "bg-yellow text-green", chevron: "green" },
  Blocked: { className: "bg-red-strong text-cream", chevron: "cream" },
  InReview: { className: "bg-blue-strong text-cream", chevron: "cream" },
  Finished: { className: "bg-light-green-soft text-green", chevron: "secondary" },
  Discarded: { className: "bg-ash text-secondary line-through", chevron: "secondary" },
};

type StatusBadgeProps = {
  status: ProjectStatus;
  className?: string;
} & (
  | { editable?: false }
  | {
      /** Figma "Editable": shows the chevron and opens the menu to change the status. */
      editable: true;
      /** Accessible name of the menu, e.g. "Estado de Bocetar logotipo". */
      label: string;
      onChange: (status: ProjectStatus) => void;
      disabled?: boolean;
    }
);

/** Status of a project, stage or task. */
export function StatusBadge(props: StatusBadgeProps) {
  const { status, className = "" } = props;
  const variant = VARIANTS[status];
  const badgeClass = `inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-caption-strong whitespace-nowrap ${variant.className} ${className}`;

  if (!props.editable) return <span className={badgeClass}>{STATUS_LABELS[status]}</span>;

  // A transparent native select over the badge keeps the menu accessible and keyboard friendly.
  return (
    <span className={`relative ${badgeClass} ${props.disabled ? "opacity-50" : ""} focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-[#2563eb]`}>
      {STATUS_LABELS[status]}
      <Image src={`/icons/chevron-down-${variant.chevron}.svg`} alt="" width={12} height={12} />
      <select
        aria-label={props.label}
        value={status}
        disabled={props.disabled}
        onChange={(e: ChangeEvent<HTMLSelectElement>) => props.onChange(e.target.value as ProjectStatus)}
        // Clicks on the badge must not reach a clickable parent such as a post-it.
        onClick={(e) => e.stopPropagation()}
        className="absolute inset-0 cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed"
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABELS[s]}
          </option>
        ))}
      </select>
    </span>
  );
}
