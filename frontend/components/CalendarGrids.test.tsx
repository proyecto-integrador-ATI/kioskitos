import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

// services/tasks and services/events import the API client, which throws without its env var.
vi.mock("../services/api", () => ({ apiFetch: vi.fn() }));

import { HOUR_HEIGHT, toCalendarItems, visibleRange } from "../services/calendar";
import type { CalendarEvent } from "../services/events";
import type { UserTask } from "../services/tasks";
import { CalendarMonthGrid } from "./CalendarMonthGrid";
import { CalendarWeekGrid } from "./CalendarWeekGrid";

// Local times in the week of Monday 7 December 2026, so the tests hold in any time zone.
const local = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
const NOW = new Date(2026, 11, 10, 12, 30); // Thursday 10, 12:30
const WEEK = visibleRange("week", NOW).days;
const MONTH = visibleRange("month", NOW).days;

const task = (id: string, name: string, day: number, from: number, to: number): UserTask => ({
  id,
  name,
  projectId: "p1",
  projectName: "Identidad visual",
  clientName: "Luna Café",
  stageId: null,
  stageName: null,
  status: "InProgress",
  priority: "Medium",
  dueDate: null,
  plannedStart: local(day, from),
  plannedEnd: local(day, to),
  planningId: "b1",
  isAllDay: false,
  estimatedHours: null,
});

const event = (id: string, title: string, startsAt: string, endsAt: string, isAllDay = false): CalendarEvent => ({
  id,
  title,
  description: null,
  startsAt,
  endsAt,
  isAllDay,
  link: null,
  syncStatus: "Synced",
  syncError: null,
  googleEventId: null,
  createdAt: "2026-12-01T12:00:00Z",
  updatedAt: "2026-12-01T12:00:00Z",
});

describe("CalendarWeekGrid", () => {
  it("lists each day's blocks in its column, placed by time", async () => {
    const relevar = task("t1", "Relevar referencias", 7, 9, 11);
    const onOpenTask = vi.fn();
    render(
      <CalendarWeekGrid
        days={WEEK}
        items={toCalendarItems([relevar], [event("e1", "Reunión con Ana", local(8, 10), local(8, 11, 30))])}
        now={NOW}
        onOpenTask={onOpenTask}
      />,
    );

    const monday = within(screen.getByRole("list", { name: "Lunes 7 de diciembre" }));
    const block = monday.getByRole("button", { name: "Relevar referencias, En curso, 09:00 a 11:00" });
    // The grid starts at 08:00, so 09:00 is one hour down; 2 h tall, and it writes its status.
    expect(block.closest("li")).toHaveStyle({ top: `${HOUR_HEIGHT}px`, height: `${2 * HOUR_HEIGHT}px` });
    expect(block).toHaveTextContent("En curso");
    await userEvent.click(block);
    expect(onOpenTask).toHaveBeenCalledWith(relevar);

    const tuesday = within(screen.getByRole("list", { name: "Martes 8 de diciembre" }));
    expect(tuesday.getByRole("link", { name: /^Reunión con Ana, evento de Google Calendar/ })).toBeInTheDocument();
  });

  it("puts overlapping blocks side by side", () => {
    render(
      <CalendarWeekGrid
        days={WEEK}
        items={toCalendarItems([task("t1", "Bocetos", 9, 10, 12), task("t2", "Paleta", 9, 11, 12)], [])}
        now={NOW}
        onOpenTask={() => {}}
      />,
    );

    const [first, second] = within(screen.getByRole("list", { name: "Miércoles 9 de diciembre" })).getAllByRole(
      "listitem",
    );
    expect(first).toHaveStyle({ left: "0%", width: "50%" });
    expect(second).toHaveStyle({ left: "50%", width: "50%" });
  });

  it("shows all-day events in their own row, and marks today", () => {
    render(
      <CalendarWeekGrid
        days={WEEK}
        items={toCalendarItems([], [event("e2", "Viaje a Colonia", "2026-12-12T00:00:00Z", "2026-12-13T00:00:00Z", true)])}
        now={NOW}
        onOpenTask={() => {}}
      />,
    );

    const allDay = within(screen.getByRole("list", { name: "Todo el día" }));
    const bar = allDay.getByRole("link", { name: /^Viaje a Colonia, .*todo el día, 12 dic$/ });
    // Saturday is the 6th column.
    expect(bar.closest("li")).toHaveStyle({ gridColumn: "6 / span 1" });
    expect(screen.getByRole("list", { name: "Sábado 12 de diciembre" })).toBeEmptyDOMElement();
    expect(screen.getByRole("list", { name: "Jueves 10 de diciembre" })).toHaveAttribute("aria-current", "date");
    expect(screen.getByRole("list", { name: "Lunes 7 de diciembre" })).not.toHaveAttribute("aria-current");
  });

  it("draws items that go past midnight as bars across their days, not in the hour grid", () => {
    render(
      <CalendarWeekGrid
        days={WEEK}
        items={toCalendarItems(
          [task("t1", "Entrega nocturna", 8, 22, 23)],
          [
            event("e1", "Congreso", local(8, 9), local(10, 10)),
            event("e2", "Retiro", local(9, 9), local(16, 18)),
            event("e3", "Viaje", local(5, 8), local(7, 20)),
          ],
        )}
        now={NOW}
        onOpenTask={() => {}}
      />,
    );

    const allDay = within(screen.getByRole("list", { name: "Todo el día" }));
    const congreso = allDay.getByRole("link", { name: /^Congreso, .*8 dic 09:00 a 10 dic 10:00$/ }).closest("li");
    // Tuesday to Thursday, first lane.
    expect(congreso).toHaveStyle({ gridColumn: "2 / span 3", gridRow: "1" });
    // Overlaps the Congreso on Wednesday and Thursday: next lane; it goes on after Sunday.
    const retiro = allDay.getByRole("link", { name: /^Retiro/ });
    expect(retiro.closest("li")).toHaveStyle({ gridColumn: "3 / span 5", gridRow: "2" });
    expect(retiro).toHaveClass("rounded-r-none");
    // Started the week before: only Monday, squared on the left. Free lane 1 on Monday.
    const viaje = allDay.getByRole("link", { name: /^Viaje/ });
    expect(viaje.closest("li")).toHaveStyle({ gridColumn: "1 / span 1", gridRow: "1" });
    expect(viaje).toHaveClass("rounded-l-none");

    // A task inside one evening stays in the hour grid; the bars leave the day columns empty.
    expect(screen.getByRole("list", { name: "Martes 8 de diciembre" })).toHaveTextContent("Entrega nocturna");
    expect(screen.getByRole("list", { name: "Miércoles 9 de diciembre" })).toBeEmptyDOMElement();
    // The bars do not stretch the hours to midnight.
    expect(screen.queryByText("00:00")).not.toBeInTheDocument();
  });

  it("stretches the hours to show an early task", () => {
    render(
      <CalendarWeekGrid days={WEEK} items={toCalendarItems([task("t1", "Temprano", 11, 6, 7)], [])} now={NOW} onOpenTask={() => {}} />,
    );

    expect(screen.getByText("06:00")).toBeInTheDocument();
    expect(screen.getByText("18:00")).toBeInTheDocument();
    expect(screen.queryByText("05:00")).not.toBeInTheDocument();
  });
});

describe("CalendarMonthGrid", () => {
  it("shows two items per day and opens the day for the rest", async () => {
    const onShowDay = vi.fn();
    const onOpenTask = vi.fn();
    const bocetos = task("t1", "Bocetos web", 10, 9, 10);
    render(
      <CalendarMonthGrid
        days={MONTH}
        month={NOW}
        items={toCalendarItems(
          [bocetos, task("t2", "Diseño de inicio", 10, 15, 16)],
          [
            event("e1", "Llamada", local(10, 11), local(10, 12)),
            event("e2", "Feriado", "2026-12-10T00:00:00Z", "2026-12-11T00:00:00Z", true),
          ],
        )}
        now={NOW}
        onOpenTask={onOpenTask}
        onShowDay={onShowDay}
      />,
    );

    // The all-day event is a bar on the first lane; the day's items follow by time and only
    // Bocetos web fits: Llamada and Diseño de inicio are counted in "+2 más".
    const bars = within(screen.getByRole("list", { name: "Todo el día, semana del lunes 7 de diciembre" }));
    expect(bars.getByRole("link", { name: /^Feriado/ }).closest("li")).toHaveStyle({ gridColumn: "4 / span 1", gridRow: "2" });
    const thursday = within(screen.getByRole("region", { name: "Jueves 10 de diciembre" }));
    expect(thursday.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Bocetos web"]);
    expect(thursday.getByRole("listitem")).toHaveStyle({ gridRow: "3" });
    await userEvent.click(thursday.getByRole("button", { name: /^Bocetos web/ }));
    expect(onOpenTask).toHaveBeenCalledWith(bocetos);

    await userEvent.click(thursday.getByRole("button", { name: "Ver 2 más del jueves 10 de diciembre" }));
    expect(onShowDay).toHaveBeenCalledWith(new Date(2026, 11, 10));
  });

  it("draws items over several days as bars, cut at the end of the month", () => {
    render(
      <CalendarMonthGrid
        days={MONTH}
        month={NOW}
        items={toCalendarItems(
          [],
          [
            event("e1", "Congreso", local(29, 9), new Date(2027, 0, 2, 10).toISOString()),
            event("e2", "Retiro", local(12, 9), local(15, 18)),
          ],
        )}
        now={NOW}
        onOpenTask={() => {}}
        onShowDay={() => {}}
      />,
    );

    // Tuesday 29 to Thursday 31 only: 1 and 2 January belong to the next month.
    const lastWeek = within(screen.getByRole("list", { name: "Todo el día, semana del lunes 28 de diciembre" }));
    const congreso = lastWeek.getByRole("link", { name: /^Congreso, .*29 dic 09:00 a 2 ene 10:00$/ });
    expect(congreso.closest("li")).toHaveStyle({ gridColumn: "2 / span 3" });
    expect(congreso).toHaveClass("rounded-r-none");
    expect(congreso).toHaveTextContent("09:00Congreso");

    // Saturday 12 to Tuesday 15: one piece per week, squared where it goes on.
    const first = within(screen.getByRole("list", { name: "Todo el día, semana del lunes 7 de diciembre" }));
    expect(first.getByRole("link", { name: /^Retiro/ }).closest("li")).toHaveStyle({ gridColumn: "6 / span 2" });
    expect(first.getByRole("link", { name: /^Retiro/ })).toHaveClass("rounded-r-none");
    const second = within(screen.getByRole("list", { name: "Todo el día, semana del lunes 14 de diciembre" }));
    expect(second.getByRole("link", { name: /^Retiro/ }).closest("li")).toHaveStyle({ gridColumn: "1 / span 2" });
    expect(second.getByRole("link", { name: /^Retiro/ })).toHaveClass("rounded-l-none");
  });

  it("marks today and leaves the days of other months empty", () => {
    render(
      <CalendarMonthGrid
        days={MONTH}
        month={NOW}
        items={toCalendarItems([task("t1", "De noviembre", 30, 9, 10)].map((t) => ({
          ...t,
          plannedStart: new Date(2026, 10, 30, 9).toISOString(),
          plannedEnd: new Date(2026, 10, 30, 10).toISOString(),
        })), [])}
        now={NOW}
        onOpenTask={() => {}}
        onShowDay={() => {}}
      />,
    );

    expect(screen.getAllByRole("region")).toHaveLength(35);
    expect(screen.getByRole("region", { name: "Jueves 10 de diciembre" })).toHaveAttribute("aria-current", "date");
    expect(screen.queryByText("De noviembre")).not.toBeInTheDocument();
  });
});
