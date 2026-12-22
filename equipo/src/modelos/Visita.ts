/** Estados de una visita (tabla desplazamientos de la API) */
export type EstadoVisita = "enviado" | "en_ruta" | "en_sitio" | "terminado" | "cancelado";

export interface DatosVisita {
  id: string;
  estado: EstadoVisita;
  tecnico_id?: string;
  enviado_at: string;
  inicio_at: string | null;
  llegada_at: string | null;
  fin_at?: string | null;
  // Desde dónde salió (al tocar "Iniciar ruta")
  inicio_direccion?: string | null;
  sale_de_sede?: boolean | null;
  // Solo en "Mis visitas"
  incident_id?: string;
  punto_venta?: string;
  descripcion?: string;
  punto_lat?: number | null;
  punto_lng?: number | null;
}

export const ETIQUETA_VISITA: Record<EstadoVisita, string> = {
  enviado: "Por iniciar",
  en_ruta: "En camino",
  en_sitio: "En el punto",
  terminado: "Terminada",
  cancelado: "Cancelada",
};

/** Una visita a un punto: el técnico la recorre con Iniciar ruta → Llegué al punto → Terminé */
export class Visita {
  constructor(private readonly d: DatosVisita) {}

  static desde(d: DatosVisita): Visita {
    return new Visita(d);
  }

  get id() {
    return this.d.id;
  }
  get estado() {
    return this.d.estado;
  }
  get etiqueta() {
    return ETIQUETA_VISITA[this.d.estado] ?? this.d.estado;
  }
  get ticketId() {
    return this.d.incident_id ?? "";
  }
  get puntoVenta() {
    return this.d.punto_venta ?? "";
  }
  get descripcion() {
    return this.d.descripcion ?? "";
  }
  get inicio() {
    return this.d.inicio_at ? new Date(this.d.inicio_at) : null;
  }
  /** "la sede", la dirección desde donde salió, o null si no se sabe */
  get salidaDesde(): string | null {
    if (this.d.sale_de_sede) return "la sede";
    return this.d.inicio_direccion ?? null;
  }
  get llegada() {
    return this.d.llegada_at ? new Date(this.d.llegada_at) : null;
  }
  /** Coordenadas del punto, si ya se conocen (se aprenden en la primera visita) */
  get ubicacionPunto(): { lat: number; lng: number } | null {
    return this.d.punto_lat != null && this.d.punto_lng != null ? { lat: this.d.punto_lat, lng: this.d.punto_lng } : null;
  }

  esDe(usuarioId: string) {
    return !this.d.tecnico_id || this.d.tecnico_id === usuarioId;
  }
  /** Todavía no termina ni se canceló */
  get estaAbierta() {
    return this.d.estado === "enviado" || this.d.estado === "en_ruta" || this.d.estado === "en_sitio";
  }
}
