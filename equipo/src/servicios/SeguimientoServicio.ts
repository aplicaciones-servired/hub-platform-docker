import { ApiCliente } from "./ApiCliente";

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
}
