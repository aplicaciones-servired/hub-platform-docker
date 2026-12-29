import { ApiCliente } from "./ApiCliente";
import { Ticket, type DatosTicket, type EstadoTicket } from "../modelos/Ticket";

/** Un punto de venta que coincide con el código escrito (para "Nuevo ticket") */
export interface Sucursal {
  documento: string;
  nombre: string;
}

/** Lo que se envía al crear un ticket desde la app (lo mismo que pide el formulario del panel) */
export interface DatosNuevoTicket {
  /** Código de la sucursal del punto: el ticket queda a nombre de ese punto */
  documento: string;
  punto_venta: string;
  reportante_nombre: string;
  reportante_cedula: string;
  telefono: string;
  categoria: string;
  descripcion: string;
  /** Llaves de las fotos ya subidas */
  imagenes: string[];
}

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

  /** Los puntos de venta cuyo código o nombre contiene lo escrito (máximo 5, igual que en el panel) */
  async buscarSucursales(texto: string): Promise<Sucursal[]> {
    if (!texto.trim()) return [];
    return this.api.get<Sucursal[]>(`/auth/sucursales?q=${encodeURIComponent(texto.trim())}`);
  }

  /** Crea un ticket a nombre de un punto de venta. La API lo deja asignado al técnico y En proceso. */
  async crear(datos: DatosNuevoTicket): Promise<Ticket> {
    return Ticket.desde(
      await this.api.post<DatosTicket>("/incidents", {
        documento: datos.documento.trim(),
        punto_venta: datos.punto_venta,
        reportante_nombre: datos.reportante_nombre.trim(),
        reportante_cedula: datos.reportante_cedula.trim(),
        telefono: datos.telefono.trim(),
        categoria: datos.categoria,
        descripcion: datos.descripcion.trim(),
        ...(datos.imagenes.length > 0 ? { imagenes: datos.imagenes } : {}),
      })
    );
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
