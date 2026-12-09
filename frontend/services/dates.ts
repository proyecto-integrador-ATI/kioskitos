// Dates as the Figma screens show them ("22 dic", "22 dic 2026", "Jueves 3 de diciembre").
// Backend dates are "YYYY-MM-DD" strings; they are compared as strings to avoid time zone shifts.

const SHORT_MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const parts = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
};

/** "2026-12-22" → "22 dic". */
export function formatShortDate(date: string): string {
  const { month, day } = parts(date);
  return `${day} ${SHORT_MONTHS[month - 1]}`;
}

/** "2026-12-22" → "22 dic 2026". */
export function formatLongDate(date: string): string {
  return `${formatShortDate(date)} ${parts(date).year}`;
}

/** Today in the user's time zone, as "YYYY-MM-DD". */
export function todayIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** "2026-12-31" + 1 → "2027-01-01". */
export function addDays(date: string, days: number): string {
  const { year, month, day } = parts(date);
  return todayIso(new Date(year, month - 1, day + days));
}

/** Days from one date to another: "2026-12-12" → "2026-12-10" is -2. */
export function daysBetween(from: string, to: string): number {
  const utc = (date: string) => {
    const { year, month, day } = parts(date);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((utc(to) - utc(from)) / (24 * 60 * 60 * 1000));
}

/** Heading of the "Hoy" screen: "Jueves 3 de diciembre". */
export function formatTodayHeading(now = new Date()): string {
  const text = new Intl.DateTimeFormat("es-UY", { weekday: "long", day: "numeric", month: "long" }).format(now);
  // Intl may add a comma after the weekday ("jueves, 3 de diciembre").
  const clean = text.replace(",", "");
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export type DueInfo = { label: string; overdue: boolean };

/** Due date of a pending task relative to today: "Venció el 1 dic", "Hoy", "Mañana", "8 dic" or "Sin fecha". */
export function dueInfo(dueDate: string | null, today = todayIso()): DueInfo {
  if (!dueDate) return { label: "Sin fecha", overdue: false };
  if (dueDate < today) return { label: `Venció el ${formatShortDate(dueDate)}`, overdue: true };
  if (dueDate === today) return { label: "Hoy", overdue: false };
  if (dueDate === addDays(today, 1)) return { label: "Mañana", overdue: false };
  return { label: formatShortDate(dueDate), overdue: false };
}
