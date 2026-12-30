import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

// services/tasks and services/events import the API client, which throws without its env var.
vi.mock("../services/api", () => ({ apiFetch: vi.fn() }));

import { TASK_DRAG_TYPE } from "../services/calendar";
import type { CalendarEvent } from "../services/events";
import type { UserTask } from "../services/tasks";
import { CalendarEventBlock } from "./CalendarEventBlock";
import { CalendarTaskBlock } from "./CalendarTaskBlock";
import { UpcomingTaskItem } from "./UpcomingTaskItem";

// Local times, so the expected "09:00–11:00" holds in any time zone.
const local = (hour: number, minute = 0) => new Date(2026, 11, 10, hour, minute).toISOString();

const TASK: UserTask = {
  id: "t1",
  name: "Bocetar logotipo",
  projectId: "p1",
  projectName: "Identidad visual",
  clientName: "Luna Café",
  stageId: "s1",
  stageName: "Propuestas",
  status: "InProgress",
  priority: "High",
  dueDate: "2026-12-18",
  plannedStart: local(9),
  plannedEnd: local(11),
  planningId: "b1",
  isAllDay: false,
  estimatedHours: null,
};

const EVENT: CalendarEvent = {
  id: "e1",
  title: "Reunión con Ana",
  description: null,
  startsAt: local(10),
  endsAt: local(11, 30),
  isAllDay: false,
  link: null,
  syncStatus: "Synced",
  syncError: null,
  googleEventId: "g1",
  createdAt: "2026-12-01T12:00:00Z",
  updatedAt: "2026-12-01T12:00:00Z",
};

describe("CalendarTaskBlock", () => {
  it("shows the times, name and context, and tells the status to screen readers", async () => {
    const onOpen = vi.fn();
    render(<CalendarTaskBlock task={TASK} onOpen={onOpen} />);

    const block = screen.getByRole("button", { name: "Bocetar logotipo, En curso, 09:00 a 11:00" });
    expect(block).toHaveTextContent("09:00–11:00");
    expect(block).toHaveTextContent("Luna Café · Propuestas");
    expect(block).not.toHaveTextContent("En curso");

    await userEvent.click(block);
    expect(onOpen).toHaveBeenCalled();
  });

  it("writes the status when asked and uses the project when there is no stage", () => {
    render(<CalendarTaskBlock task={{ ...TASK, stageId: null, stageName: null }} showStatus onOpen={() => {}} />);

    const block = screen.getByRole("button", { name: /^Bocetar logotipo/ });
    expect(block).toHaveTextContent("En curso");
    expect(block).toHaveTextContent("Luna Café · Identidad visual");
  });

  it("shows only the name in the compact format", () => {
    render(<CalendarTaskBlock task={TASK} format="compact" onOpen={() => {}} />);

    expect(screen.getByRole("button", { name: /^Bocetar logotipo/ })).toHaveTextContent(/^Bocetar logotipo$/);
  });

  it("strikes through a discarded task", () => {
    render(<CalendarTaskBlock task={{ ...TASK, status: "Discarded" }} onOpen={() => {}} />);

    expect(screen.getByText("Bocetar logotipo")).toHaveClass("line-through");
    expect(screen.getByRole("button", { name: /Descartado/ })).toBeInTheDocument();
  });
});

describe("CalendarTaskBlock, all-day block", () => {
  it("names it as a whole day with its date instead of times", async () => {
    const onOpen = vi.fn();
    render(
      <CalendarTaskBlock
        task={{ ...TASK, isAllDay: true, plannedStart: "2026-12-11T00:00:00Z", plannedEnd: "2026-12-12T00:00:00Z" }}
        format="compact"
        onOpen={onOpen}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Bocetar logotipo, En curso, todo el día, 11 dic" }));
    expect(onOpen).toHaveBeenCalled();
  });
});

describe("CalendarEventBlock", () => {
  it("opens the summary instead of linking when it gets onOpen", async () => {
    const onOpen = vi.fn();
    render(<CalendarEventBlock event={EVENT} onOpen={onOpen} />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Reunión con Ana, evento de Google Calendar/ }));
    expect(onOpen).toHaveBeenCalled();
  });

  it("links to the event and says it comes from Google Calendar", () => {
    render(<CalendarEventBlock event={EVENT} />);

    const link = screen.getByRole("link", { name: "Reunión con Ana, evento de Google Calendar, 10:00 a 11:30" });
    expect(link).toHaveAttribute("href", "/events/e1");
    expect(link).toHaveTextContent("10:00–11:30");
    expect(link).toHaveTextContent("Google Calendar");
  });

  it("names an all-day event as such, with its dates", () => {
    render(
      <>
        <CalendarEventBlock
          event={{ ...EVENT, title: "Feriado", isAllDay: true, startsAt: "2026-12-25T00:00:00Z", endsAt: "2026-12-26T00:00:00Z" }}
          format="compact"
        />
        <CalendarEventBlock
          event={{ ...EVENT, title: "Vacaciones", isAllDay: true, startsAt: "2026-12-28T00:00:00Z", endsAt: "2027-01-01T00:00:00Z" }}
          format="compact"
        />
      </>,
    );

    expect(
      screen.getByRole("link", { name: "Feriado, evento de Google Calendar, todo el día, 25 dic" }),
    ).toHaveTextContent(/^Feriado$/);
    expect(
      screen.getByRole("link", { name: "Vacaciones, evento de Google Calendar, todo el día, 28 dic a 31 dic" }),
    ).toBeInTheDocument();
  });

  it("gives a compact event over several days its dates and start time", () => {
    const start = new Date(2026, 11, 29, 9);
    const end = new Date(2026, 11, 31, 10);
    render(
      <CalendarEventBlock
        event={{ ...EVENT, title: "Congreso", startsAt: start.toISOString(), endsAt: end.toISOString() }}
        format="compact"
      />,
    );

    expect(
      screen.getByRole("link", { name: "Congreso, evento de Google Calendar, 29 dic 09:00 a 31 dic 10:00" }),
    ).toHaveTextContent(/^09:00Congreso$/);
  });
});

describe("UpcomingTaskItem", () => {
  it("shows the task with its client, project, priority and due date, and opens it", async () => {
    const onOpen = vi.fn();
    render(<UpcomingTaskItem task={TASK} onOpen={onOpen} today="2026-12-10" />);

    const item = screen.getByRole("article", { name: "Bocetar logotipo" });
    expect(item).toHaveTextContent("Luna Café · Identidad visual");
    expect(item).toHaveTextContent("Prioridad alta");
    expect(item).toHaveTextContent("Entrega: 18 dic");

    await userEvent.click(screen.getByRole("button", { name: "Bocetar logotipo" }));
    expect(onOpen).toHaveBeenCalled();
  });

  it("can be dragged to the calendar, and planned with its button", async () => {
    const onPlan = vi.fn();
    const onOpen = vi.fn();
    render(<UpcomingTaskItem task={TASK} onOpen={onOpen} onPlan={onPlan} today="2026-12-10" />);

    const item = screen.getByRole("article", { name: "Bocetar logotipo" });
    const setData = vi.fn();
    expect(item).toHaveAttribute("draggable", "true");
    fireEvent.dragStart(item, { dataTransfer: { setData, effectAllowed: "none" } });
    expect(setData).toHaveBeenCalledWith(TASK_DRAG_TYPE, "p1:t1");

    await userEvent.click(screen.getByRole("button", { name: "Planificar Bocetar logotipo" }));
    expect(onPlan).toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("warns when the task is overdue", () => {
    render(<UpcomingTaskItem task={{ ...TASK, dueDate: "2026-12-08" }} onOpen={() => {}} today="2026-12-10" />);

    expect(screen.getByText("Venció el 8 dic")).toBeInTheDocument();
  });

  it("says when there is no due date", () => {
    render(<UpcomingTaskItem task={{ ...TASK, dueDate: null, priority: "Low" }} onOpen={() => {}} />);

    expect(screen.getByText("Sin fecha de entrega")).toBeInTheDocument();
    expect(screen.getByText("Prioridad baja")).toBeInTheDocument();
  });
});
