import { ApiCliente } from "./ApiCliente";
import { Ticket, type DatosTicket, type EstadoTicket } from "../modelos/Ticket";

/** Las pestañas de la lista de tickets */
export type Bandeja = "mios" | "sin_asignar" | "resueltos";

export interface PaginaTickets {
  tickets: Ticket[];
  total: number;
  pagina: number;
  totalPaginas: number;
}

/** Consultar y gestionar tickets (las mismas rutas que usa el dashboard web) */
export class TicketsServicio {
  constructor(private readonly api: ApiCliente = ApiCliente.get()) {}

  async listar(bandeja: Bandeja, opciones: { estado?: EstadoTicket; buscar?: string; pagina?: number } = {}): Promise<PaginaTickets> {
    const q = new URLSearchParams({ page: String(opciones.pagina ?? 1), limit: "20" });
    if (bandeja === "mios") q.set("assignedOnly", "true");
    if (bandeja === "sin_asignar") q.set("asignado", "sin_asignar");
    if (bandeja === "resueltos") {
      q.set("assignedOnly", "true");
      q.set("estado", "resuelto");
    } else if (opciones.estado) {
      q.set("estado", opciones.estado);
    }
    if (opciones.buscar?.trim()) q.set("search", opciones.buscar.trim());

    const r = await this.api.get<{ items: DatosTicket[]; total: number; page: number; totalPages: number }>(
      `/incidents?${q.toString()}`
    );
    let tickets = r.items.map(Ticket.desde);
    // En "Mis tickets" los resueltos van en su propia pestaña
    if (bandeja === "mios" && !opciones.estado) tickets = tickets.filter((t) => !t.estaResuelto);
    if (bandeja === "sin_asignar") tickets = tickets.filter((t) => !t.estaResuelto);
    return { tickets, total: r.total, pagina: r.page, totalPaginas: r.totalPages };
  }

  async obtener(id: string): Promise<Ticket> {
    return Ticket.desde(await this.api.get<DatosTicket>(`/incidents/${id}`));
  }

  /** Tomar el ticket: el técnico se lo asigna a sí mismo */
  async tomar(id: string, usuarioId: string): Promise<Ticket> {
    return Ticket.desde(await this.api.patch<DatosTicket>(`/incidents/${id}`, { tecnico_id: usuarioId }));
  }

  async cambiarEstado(id: string, estado: Exclude<EstadoTicket, "resuelto" | "abierto">): Promise<Ticket> {
    return Ticket.desde(await this.api.patch<DatosTicket>(`/incidents/${id}`, { estado }));
  }

  /** Resolver: la solución es obligatoria; las fotos son las llaves que devolvió la subida */
  async resolver(id: string, solucion: string, fotos: string[]): Promise<Ticket> {
    return Ticket.desde(
      await this.api.patch<DatosTicket>(`/incidents/${id}`, {
        estado: "resuelto",
        solucion: solucion.trim(),
        solucion_imagenes: fotos,
      })
    );
  }
}
