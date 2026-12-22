import { ApiCliente } from "./ApiCliente";
import { Visita, type DatosVisita } from "../modelos/Visita";

/** Una ubicación del celular, lista para enviar a la API */
export interface PuntoGps {
  lat: number;
  lng: number;
  precision_m?: number;
  /** Hora en que el celular la tomó (ISO) */
  tomada_at: string;
}

export interface Jornada {
  id: string;
  inicio_at: string;
  fin_at: string | null;
}

/** Máximo de ubicaciones por envío (la API acepta 60) */
export const MAX_POR_ENVIO = 60;

/** Seguimiento de técnicos (TecniRuta): jornada y envío de ubicaciones. Rutas /api/seguimiento/... */
export class SeguimientoServicio {
  constructor(private readonly api: ApiCliente = ApiCliente.get()) {}

  /** La jornada iniciada, o null si no hay */
  async miJornada(): Promise<Jornada | null> {
    const r = await this.api.get<{ jornada: Jornada | null }>("/seguimiento/mi-jornada");
    return r.jornada;
  }

  /** "Iniciar jornada" */
  async iniciarJornada(): Promise<Jornada> {
    const r = await this.api.post<{ jornada: Jornada }>("/seguimiento/jornada/iniciar");
    return r.jornada;
  }

  /** "Regresé a la sede" */
  async terminarJornada(): Promise<void> {
    await this.api.post("/seguimiento/jornada/terminar");
  }

  /** Envía un paquete de ubicaciones (máximo 60) */
  async enviarUbicaciones(puntos: PuntoGps[]): Promise<void> {
    await this.api.post("/seguimiento/ubicaciones", { puntos: puntos.slice(0, MAX_POR_ENVIO) });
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

  /** "Llegué al punto": con la ubicación si el GPS respondió */
  async llegue(id: string, ubicacion: { lat: number; lng: number } | null): Promise<void> {
    await this.api.post(`/seguimiento/visitas/${id}/llegue`, ubicacion ? { lat: ubicacion.lat, lng: ubicacion.lng } : {});
  }

  /** "Terminé": la API pide que el ticket ya esté resuelto */
  async terminarVisita(id: string): Promise<void> {
    await this.api.post(`/seguimiento/visitas/${id}/terminar`);
  }
}
