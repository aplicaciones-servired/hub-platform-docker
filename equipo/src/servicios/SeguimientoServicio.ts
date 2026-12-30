import { ApiCliente } from "./ApiCliente";
import { Visita, type DatosVisita } from "../modelos/Visita";

/** Una ubicación del celular, lista para enviar a la API */
export interface PuntoGps {
  lat: number;
  lng: number;
  precision_m?: number;
  /** Hacia dónde va o mira el técnico, en grados (0 = norte, 90 = oriente). Opcional. */
  rumbo?: number;
  /** Hora en que el celular la tomó (ISO) */
  tomada_at: string;
}

export interface Jornada {
  id: string;
  inicio_at: string;
  fin_at: string | null;
}

/** Lo que responde /mi-jornada */
export interface EstadoRecorrido {
  jornada: Jornada | null;
  /** La ruta en la que va ahora (o null) */
  visita_en_curso: { id: string; incident_id: string } | null;
  /** true cuando ya resolvió un ticket y no va en otra ruta: se habilita "Llegué a la sede" */
  puede_regresar: boolean;
}

/** Máximo de ubicaciones por envío (la API acepta 60) */
export const MAX_POR_ENVIO = 60;

/** Seguimiento de técnicos (TecniRuta): jornada y envío de ubicaciones. Rutas /api/seguimiento/... */
export class SeguimientoServicio {
  constructor(private readonly api: ApiCliente = ApiCliente.get()) {}

  /** El recorrido activo (o null) y si ya puede tocar "Llegué a la sede" */
  async miJornada(): Promise<EstadoRecorrido> {
    return this.api.get<EstadoRecorrido>("/seguimiento/mi-jornada");
  }

  /** "Iniciar jornada" */
  async iniciarJornada(): Promise<Jornada> {
    const r = await this.api.post<{ jornada: Jornada }>("/seguimiento/jornada/iniciar");
    return r.jornada;
  }

  /** "Llegué a la sede" */
  async terminarJornada(): Promise<void> {
    await this.api.post("/seguimiento/jornada/terminar");
  }

  /** Envía un paquete de ubicaciones (máximo 60). Dice si el recorrido se cerró solo (entró a la sede). */
  async enviarUbicaciones(puntos: PuntoGps[]): Promise<{ recorrido_cerrado?: boolean }> {
    return this.api.post<{ recorrido_cerrado?: boolean }>("/seguimiento/ubicaciones", { puntos: puntos.slice(0, MAX_POR_ENVIO) });
  }

  /** "Iniciar ruta" en cualquier ticket mío (abre el recorrido si es el primero) */
  /** Giró el celular: solo el rumbo (0 a 359), para que el cono del panel gire al instante */
  async enviarRumbo(rumbo: number): Promise<void> {
    await this.api.post("/seguimiento/rumbo", { rumbo });
  }

  async iniciarRutaTicket(ticketId: string, salida: { lat: number; lng: number; direccion: string | null } | null): Promise<void> {
    await this.api.post(
      `/seguimiento/tickets/${ticketId}/iniciar-ruta`,
      salida ? { lat: salida.lat, lng: salida.lng, ...(salida.direccion ? { direccion: salida.direccion } : {}) } : {}
    );
  }

  // ─────────────── Visitas ───────────────

  /** Las visitas que tengo por hacer o haciendo */
  async misVisitas(): Promise<Visita[]> {
    const r = await this.api.get<{ visitas: DatosVisita[] }>("/seguimiento/mis-visitas");
    return r.visitas.map(Visita.desde);
  }

  /** La última visita de un ticket (o null si nunca lo enviaron a desplazamiento) */
  async visitaDelTicket(ticketId: string): Promise<Visita | null> {
    const r = await this.api.get<{ visita: DatosVisita | null }>(`/seguimiento/tickets/${ticketId}/visita`);
    return r.visita ? Visita.desde(r.visita) : null;
  }

  /** "Iniciar ruta": con dónde está el técnico y la dirección (la API decide si sale de la sede) */
  async iniciarVisita(id: string, salida: { lat: number; lng: number; direccion: string | null } | null): Promise<void> {
    await this.api.post(
      `/seguimiento/visitas/${id}/iniciar`,
      salida ? { lat: salida.lat, lng: salida.lng, ...(salida.direccion ? { direccion: salida.direccion } : {}) } : {}
    );
  }

  /**
   * "Llegué al punto": con la ubicación si el GPS respondió y la hora en que tocó el botón
   * (si no había señal se envía después, y así queda la hora real de llegada).
   */
  async llegue(id: string, ubicacion: { lat: number; lng: number } | null, hora: string): Promise<void> {
    await this.api.post(`/seguimiento/visitas/${id}/llegue`, {
      ...(ubicacion ? { lat: ubicacion.lat, lng: ubicacion.lng } : {}),
      hora,
    });
  }

  /** "Terminé": la API pide que el ticket ya esté resuelto */
  async terminarVisita(id: string): Promise<void> {
    await this.api.post(`/seguimiento/visitas/${id}/terminar`);
  }
}
