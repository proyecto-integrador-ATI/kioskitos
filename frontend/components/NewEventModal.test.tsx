import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../services/apiError";
import { ScheduleEventButton } from "./ScheduleEventButton";

const apiFetch = vi.fn();

vi.mock("../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const PROJECT = {
  id: "p1",
  clientId: "c1",
  name: "Website",
  hasStages: true,
  stages: [{ id: "s1", name: "Diseño", status: "Planning" }],
};

const CREATED = {
  id: "e1",
  title: "Entrega",
  description: null,
  startsAt: "2026-12-22T00:00:00Z",
  endsAt: "2026-12-23T00:00:00Z",
  isAllDay: true,
  isDone: false,
  link: null,
  syncStatus: "Synced",
  syncError: null,
  googleEventId: "g1",
  createdAt: "2026-12-07T12:00:00Z",
  updatedAt: "2026-12-07T12:00:00Z",
};

/** Answers the form's GETs and the POST with createEvent. */
function mockApi(createEvent: () => Promise<unknown>, calendarStatus: () => Promise<unknown> = () =>
  Promise.resolve({ status: "Connected", calendarId: "cal" })) {
  apiFetch.mockImplementation((path: string, init?: RequestInit) => {
    if (path === "/api/google-calendar/status") return calendarStatus();
    if (path === "/api/clients") return Promise.resolve([{ id: "c1", name: "Luna Café" }]);
    if (path === "/api/projects") return Promise.resolve([{ id: "p1", name: "Website", clientName: "Luna Café" }]);
    if (path === "/api/projects/p1") return Promise.resolve(PROJECT);
    if (path === "/api/events" && init?.method === "POST") return createEvent();
    return Promise.reject(new Error(`unexpected ${path}`));
  });
}

const postedBody = () => {
  const call = apiFetch.mock.calls.find(([path, init]) => path === "/api/events" && init?.method === "POST");
  return JSON.parse(call![1].body as string);
};

describe("NewEventModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("kioskitos_token", "jwt");
  });

  it("creates an event without link and shows the result in place", async () => {
    mockApi(() => Promise.resolve({ ...CREATED, title: "Arreglar la compu" }));
    const user = userEvent.setup();
    render(<ScheduleEventButton />);

    await user.click(screen.getByRole("button", { name: "Nuevo evento" }));
    expect(screen.getByRole("dialog", { name: "Nuevo evento" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Título"), "Arreglar la compu");
    await user.click(screen.getByRole("button", { name: "Crear evento" }));

    expect(await screen.findByRole("dialog", { name: "Evento creado" })).toBeInTheDocument();
    expect(screen.getByText("En Google Calendar")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver evento" })).toHaveAttribute("href", "/events/e1");
    const body = postedBody();
    expect(body.title).toBe("Arreglar la compu");
    expect(body.isAllDay).toBe(false);
    expect(body.link).toBeUndefined();

    await user.click(screen.getByRole("button", { name: "Listo" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens linked to the stage with its due date and sends the link", async () => {
    mockApi(() => Promise.resolve(CREATED));
    const user = userEvent.setup();
    render(<ScheduleEventButton link={{ type: "Stage", id: "s1", projectId: "p1" }} dueDate="2026-12-22" />);

    await user.click(screen.getByRole("button", { name: "Agendar evento" }));
    expect(screen.getByRole("dialog", { name: "Agendar evento" })).toBeInTheDocument();
    expect(screen.getByLabelText("Fecha de inicio")).toHaveValue("2026-12-22");
    expect(await screen.findByRole("option", { name: "Diseño" })).toBeInTheDocument();
    expect(screen.getByLabelText("Etapa")).toHaveValue("s1");

    await user.type(screen.getByLabelText("Título"), "Entrega");
    await user.click(screen.getByLabelText("Todo el día"));
    await user.click(screen.getByRole("button", { name: "Crear evento" }));

    await screen.findByRole("dialog", { name: "Evento creado" });
    expect(postedBody()).toEqual({
      title: "Entrega",
      isAllDay: true,
      startsAt: "2026-12-22T00:00:00Z",
      endsAt: "2026-12-23T00:00:00Z",
      link: { type: "Stage", id: "s1" },
    });
  });

  it("moves the end with the start, so an earlier date does not end on the suggested due date", async () => {
    mockApi(() => Promise.resolve(CREATED));
    const user = userEvent.setup();
    render(<ScheduleEventButton link={{ type: "Project", id: "p1" }} dueDate="2026-12-12" />);

    await user.click(screen.getByRole("button", { name: "Agendar evento" }));
    await user.type(screen.getByLabelText("Título"), "Reunión");
    await user.click(screen.getByLabelText("Todo el día"));
    fireEvent.change(screen.getByLabelText("Fecha de inicio"), { target: { value: "2026-12-10" } });

    expect(screen.getByLabelText("Fecha de fin (opcional)")).toHaveValue("2026-12-10");
    await user.click(screen.getByRole("button", { name: "Crear evento" }));

    await screen.findByRole("dialog", { name: "Evento creado" });
    expect(postedBody()).toMatchObject({ startsAt: "2026-12-10T00:00:00Z", endsAt: "2026-12-11T00:00:00Z" });
  });

  it("keeps the length of a multi-day event when its start moves", async () => {
    mockApi(() => Promise.resolve(CREATED));
    const user = userEvent.setup();
    render(<ScheduleEventButton />);

    await user.click(screen.getByRole("button", { name: "Nuevo evento" }));
    await user.click(screen.getByLabelText("Todo el día"));
    fireEvent.change(screen.getByLabelText("Fecha de inicio"), { target: { value: "2026-12-20" } });
    fireEvent.change(screen.getByLabelText("Fecha de fin (opcional)"), { target: { value: "2026-12-22" } });
    fireEvent.change(screen.getByLabelText("Fecha de inicio"), { target: { value: "2026-12-28" } });

    expect(screen.getByLabelText("Fecha de fin (opcional)")).toHaveValue("2026-12-30");
  });

  it("shows a pending event with its reason and the retry", async () => {
    mockApi(() => Promise.resolve({ ...CREATED, syncStatus: "Pending", syncError: "NotConnected", googleEventId: null }));
    const user = userEvent.setup();
    render(<ScheduleEventButton />);

    await user.click(screen.getByRole("button", { name: "Nuevo evento" }));
    await user.type(screen.getByLabelText("Título"), "Entrega");
    await user.click(screen.getByRole("button", { name: "Crear evento" }));

    expect(await screen.findByText("Pendiente de sincronizar")).toBeInTheDocument();
    expect(screen.getByText(/no está conectada/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar sincronización" })).toBeInTheDocument();
  });

  it("does not submit when the end is before the start", async () => {
    mockApi(() => Promise.resolve(CREATED));
    const user = userEvent.setup();
    render(<ScheduleEventButton />);

    await user.click(screen.getByRole("button", { name: "Nuevo evento" }));
    await user.type(screen.getByLabelText("Título"), "Reunión");
    await user.clear(screen.getByLabelText("Hora de fin"));
    await user.type(screen.getByLabelText("Hora de fin"), "08:00");
    await user.click(screen.getByRole("button", { name: "Crear evento" }));

    expect(await screen.findByText("El fin tiene que ser posterior al inicio.")).toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalledWith("/api/events", expect.anything());
  });

  it("asks to pick the entity when a link type is chosen", async () => {
    mockApi(() => Promise.resolve(CREATED));
    const user = userEvent.setup();
    render(<ScheduleEventButton />);

    await user.click(screen.getByRole("button", { name: "Nuevo evento" }));
    await user.type(screen.getByLabelText("Título"), "Reunión");
    await user.selectOptions(screen.getByLabelText("Vincular a (opcional)"), "Client");
    await user.click(screen.getByRole("button", { name: "Crear evento" }));

    expect(await screen.findByText("Elegí un cliente.")).toBeInTheDocument();
  });

  it("keeps the data and shows the error when the API fails", async () => {
    mockApi(() => Promise.reject(new ApiError(404, { errorCode: "link_not_found" })));
    const user = userEvent.setup();
    render(<ScheduleEventButton />);

    await user.click(screen.getByRole("button", { name: "Nuevo evento" }));
    await user.type(screen.getByLabelText("Título"), "Reunión");
    await user.selectOptions(screen.getByLabelText("Vincular a (opcional)"), "Client");
    await screen.findByRole("option", { name: "Luna Café" });
    await user.selectOptions(screen.getByLabelText("Cliente"), "c1");
    await user.click(screen.getByRole("button", { name: "Crear evento" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No encontramos lo que elegiste para vincular");
    expect(screen.getByLabelText("Título")).toHaveValue("Reunión");
    expect(screen.getByRole("dialog", { name: "Nuevo evento" })).toBeInTheDocument();
  });

  it("closes with Cancelar without creating anything", async () => {
    mockApi(() => Promise.resolve(CREATED));
    const user = userEvent.setup();
    render(<ScheduleEventButton />);

    await user.click(screen.getByRole("button", { name: "Nuevo evento" }));
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalledWith("/api/events", expect.anything());
  });

  it("warns that the event will stay pending when Google Calendar is not connected", async () => {
    mockApi(
      () => Promise.resolve(CREATED),
      () => Promise.resolve({ status: "NotConnected", calendarId: null }),
    );
    const user = userEvent.setup();
    render(<ScheduleEventButton />);

    await user.click(screen.getByRole("button", { name: "Nuevo evento" }));

    expect(await screen.findByText(/Todavía no conectaste Google Calendar/)).toHaveTextContent(
      "va a quedar pendiente de sincronizar",
    );
    expect(screen.getByRole("link", { name: "Conectar Google Calendar" })).toHaveAttribute("href", "/profile");
  });

  it("asks to reconnect when the Google Calendar connection stopped working", async () => {
    mockApi(
      () => Promise.resolve(CREATED),
      () => Promise.resolve({ status: "NeedsReconnect", calendarId: "cal" }),
    );
    const user = userEvent.setup();
    render(<ScheduleEventButton link={{ type: "Project", id: "p1" }} />);

    await user.click(screen.getByRole("button", { name: "Agendar evento" }));

    expect(await screen.findByText(/dejó de funcionar/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a conectar Google Calendar" })).toHaveAttribute("href", "/profile");
  });

  it("shows no warning when the status cannot be checked", async () => {
    mockApi(
      () => Promise.resolve(CREATED),
      () => Promise.reject(new ApiError(503, { errorCode: "google_unavailable" })),
    );
    const user = userEvent.setup();
    render(<ScheduleEventButton />);

    await user.click(screen.getByRole("button", { name: "Nuevo evento" }));
    await screen.findByRole("option", { name: "Sin vínculo" });

    expect(apiFetch).toHaveBeenCalledWith("/api/google-calendar/status", expect.anything());
    expect(screen.queryByText(/pendiente de sincronizar/)).not.toBeInTheDocument();
  });
});
