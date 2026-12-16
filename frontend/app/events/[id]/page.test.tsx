import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../../services/apiError";
import { setNotice, takeNotice } from "../../../services/notice";
import EventPage from "./page";

const replace = vi.fn();
const router = { replace }; // stable reference, like Next's real router
const apiFetch = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ id: "e1" }),
}));
vi.mock("../../../services/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

const PENDING = {
  id: "e1",
  title: "Entrega",
  description: null,
  startsAt: "2026-12-22T00:00:00Z",
  endsAt: "2026-12-23T00:00:00Z",
  isAllDay: true,
  isDone: false,
  link: { type: "Project", id: "p1", name: "Website" },
  syncStatus: "Pending",
  syncError: "NotConnected",
  googleEventId: null,
  createdAt: "2026-12-07T12:00:00Z",
  updatedAt: "2026-12-07T12:00:00Z",
};

describe("EventPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("kioskitos_token", "jwt");
    takeNotice();
  });

  it("shows a pending event with the reason and retries the sync", async () => {
    setNotice('Creamos el evento "Entrega" en Kioskitos.');
    apiFetch.mockImplementation((path: string, init?: RequestInit) => {
      if (path === "/api/events/e1") return Promise.resolve(PENDING);
      if (path === "/api/events/e1/sync" && init?.method === "POST")
        return Promise.resolve({ ...PENDING, syncStatus: "Synced", syncError: null, googleEventId: "g1" });
      return Promise.reject(new Error(`unexpected ${path}`));
    });
    const user = userEvent.setup();
    render(<EventPage />);

    expect(await screen.findByRole("heading", { name: "Entrega" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent('Creamos el evento "Entrega" en Kioskitos.');
    expect(screen.getByText("Pendiente de sincronizar")).toBeInTheDocument();
    expect(screen.getByText(/no está conectada/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Website" })).toHaveAttribute("href", "/projects/p1");
    expect(screen.getByRole("link", { name: "Conectar Google Calendar" })).toHaveAttribute("href", "/profile");

    await user.click(screen.getByRole("button", { name: "Reintentar sincronización" }));

    expect(await screen.findByText("En Google Calendar")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar sincronización" })).not.toBeInTheDocument();
  });

  it("shows not found for a missing event", async () => {
    apiFetch.mockRejectedValue(new ApiError(404, null));
    render(<EventPage />);

    expect(await screen.findByText("El evento no existe.")).toBeInTheDocument();
  });

  describe("editing", () => {
    const SYNCED = {
      ...PENDING,
      title: "Entrega",
      description: "Archivos finales",
      startsAt: "2026-12-22T13:00:00Z",
      endsAt: "2026-12-22T14:00:00Z",
      isAllDay: false,
      link: { type: "Client", id: "c1", name: "Luna Café", projectId: null },
      syncStatus: "Synced",
      syncError: null,
      googleEventId: "g1",
    };

    /** Answers the event, the form's lists and the PUT/PATCH with the given answers. */
    function mockApi(answers: { put?: (body: Record<string, unknown>) => Promise<unknown>; patch?: () => Promise<unknown> }) {
      apiFetch.mockImplementation((path: string, init?: RequestInit) => {
        if (path === "/api/events/e1" && init?.method === "PUT") return answers.put!(JSON.parse(init.body as string));
        if (path === "/api/events/e1/done" && init?.method === "PATCH") return answers.patch!();
        if (path === "/api/events/e1") return Promise.resolve(SYNCED);
        if (path === "/api/clients") return Promise.resolve([{ id: "c1", name: "Luna Café" }, { id: "c2", name: "Acme" }]);
        if (path === "/api/projects") return Promise.resolve([{ id: "p1", name: "Website", clientName: "Luna Café" }]);
        return Promise.reject(new Error(`unexpected ${path}`));
      });
    }

    const sentBody = (method: string) => {
      const call = apiFetch.mock.calls.find(([, init]) => init?.method === method);
      return JSON.parse(call![1].body as string);
    };

    it("opens the form filled with the event and saves the changes", async () => {
      mockApi({ put: (body) => Promise.resolve({ ...SYNCED, ...body, link: { type: "Client", id: "c2", name: "Acme", projectId: null } }) });
      const user = userEvent.setup();
      render(<EventPage />);

      await user.click(await screen.findByRole("button", { name: "Editar evento" }));
      const dialog = screen.getByRole("dialog", { name: "Editar evento" });
      const form = within(dialog);
      expect(form.getByLabelText("Título")).toHaveValue("Entrega");
      expect(form.getByLabelText("Descripción (opcional)")).toHaveValue("Archivos finales");
      expect(form.getByLabelText("Todo el día")).not.toBeChecked();
      expect(form.getByLabelText("Realizado")).not.toBeChecked();
      expect(form.getByLabelText("Hora de inicio")).toHaveValue(timeOf("2026-12-22T13:00:00Z"));
      expect(await form.findByRole("option", { name: "Luna Café" })).toBeInTheDocument();
      expect(form.getByLabelText("Cliente")).toHaveValue("c1");

      await user.clear(form.getByLabelText("Título"));
      await user.type(form.getByLabelText("Título"), "Reunión");
      await user.selectOptions(form.getByLabelText("Cliente"), "c2");
      await user.click(form.getByLabelText("Realizado"));
      await user.click(form.getByRole("button", { name: "Guardar cambios" }));

      expect(await screen.findByRole("heading", { name: "Reunión" })).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Guardamos los cambios y los actualizamos en Google Calendar.");
      expect(screen.getByRole("link", { name: "Acme" })).toHaveAttribute("href", "/clients/c2");
      expect(sentBody("PUT")).toEqual({
        title: "Reunión",
        description: "Archivos finales",
        isAllDay: false,
        startsAt: "2026-12-22T13:00:00.000Z",
        endsAt: "2026-12-22T14:00:00.000Z",
        link: { type: "Client", id: "c2" },
        isDone: true,
      });
    });

    it("removes the link and tells when Google Calendar could not be updated", async () => {
      mockApi({
        put: (body) =>
          Promise.resolve({ ...SYNCED, ...body, link: null, syncStatus: "Pending", syncError: "GoogleUnavailable" }),
      });
      const user = userEvent.setup();
      render(<EventPage />);

      await user.click(await screen.findByRole("button", { name: "Editar evento" }));
      await user.selectOptions(screen.getByLabelText("Vincular a (opcional)"), "");
      await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

      expect(await screen.findByText("Pendiente de sincronizar")).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("no pudimos actualizarlos en Google Calendar");
      expect(screen.getByText(/todavía no están en tu Google Calendar/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Reintentar sincronización" })).toBeInTheDocument();
      expect(sentBody("PUT").link).toBeUndefined();
    });

    it("keeps the form open with the error when saving fails", async () => {
      mockApi({ put: () => Promise.reject(new ApiError(404, { errorCode: "link_not_found" })) });
      const user = userEvent.setup();
      render(<EventPage />);

      await user.click(await screen.findByRole("button", { name: "Editar evento" }));
      await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

      expect(await screen.findByText("No encontramos lo que elegiste para vincular. Elegí otro.")).toBeInTheDocument();
      expect(screen.getByRole("dialog", { name: "Editar evento" })).toBeInTheDocument();
    });

    it("validates like the create form", async () => {
      mockApi({});
      const user = userEvent.setup();
      render(<EventPage />);

      await user.click(await screen.findByRole("button", { name: "Editar evento" }));
      await user.clear(screen.getByLabelText("Título"));
      await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

      expect(await screen.findByText("El título es obligatorio.")).toBeInTheDocument();
      expect(apiFetch).not.toHaveBeenCalledWith("/api/events/e1", expect.objectContaining({ method: "PUT" }));
    });

    it("cancels without saving", async () => {
      mockApi({});
      const user = userEvent.setup();
      render(<EventPage />);

      await user.click(await screen.findByRole("button", { name: "Editar evento" }));
      await user.type(screen.getByLabelText("Título"), " cambiada");
      await user.click(screen.getByRole("button", { name: "Cancelar" }));

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Entrega" })).toBeInTheDocument();
      expect(apiFetch).not.toHaveBeenCalledWith("/api/events/e1", expect.objectContaining({ method: "PUT" }));
    });

    it("marks the event as done without opening the form", async () => {
      mockApi({ patch: () => Promise.resolve({ ...SYNCED, isDone: true }) });
      const user = userEvent.setup();
      render(<EventPage />);

      await user.click(await screen.findByRole("button", { name: "Marcar como realizado" }));

      expect(await screen.findByRole("button", { name: "Desmarcar realizado" })).toBeInTheDocument();
      expect(screen.getByText("Realizado")).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(sentBody("PATCH")).toEqual({ isDone: true });
    });

    it("shows an error when marking as done fails", async () => {
      mockApi({ patch: () => Promise.reject(new Error("network")) });
      const user = userEvent.setup();
      render(<EventPage />);

      await user.click(await screen.findByRole("button", { name: "Marcar como realizado" }));

      expect(await screen.findByText("No pudimos guardar los cambios. Probá de nuevo.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Marcar como realizado" })).toBeEnabled();
    });
  });
});

/** "HH:mm" of an instant in the test's local time zone, as the time input shows it. */
function timeOf(iso: string) {
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
