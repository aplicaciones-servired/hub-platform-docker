// Seguimiento de técnicos (TecniRuta): tipos y ayudas del módulo "Seguimiento" del panel.
// Los datos vienen de la API: /api/seguimiento/tecnicos y /api/seguimiento/tecnicos/:id/ruta

export type EstadoVisita = "enviado" | "en_ruta" | "en_sitio" | "terminado" | "cancelado";

export interface VisitaMapa {
  id: string;
  estado: EstadoVisita;
  enviado_at: string;
  inicio_at: string | null;
  llegada_at: string | null;
  fin_at?: string | null;
  // Cada visita es un tramo: desde dónde salió y dónde llegó (solo en el recorrido del día)
  inicio_lat?: number | null;
  inicio_lng?: number | null;
  inicio_direccion?: string | null;
  sale_de_sede?: boolean | null;
  llegada_lat?: number | null;
  llegada_lng?: number | null;
  incident_id: string;
  punto_venta: string;
  descripcion: string;
  punto_lat: number | null;
  punto_lng: number | null;
}

export interface TecnicoMapa {
  id: string;
  nombre: string;
  en_jornada: boolean;
  jornada_inicio: string | null;
  conectado: boolean;
  ultima_ubicacion: { lat: number; lng: number; precision_m: number | null; tomada_at: string } | null;
  visitas: VisitaMapa[];
}

export interface PuntoRuta {
  lat: number;
  lng: number;
  tomada_at: string;
  desplazamiento_id: string | null;
}

export interface Coordenada {
  lat: number;
  lng: number;
}

export interface RutaDelDia {
  tecnico: { id: string; nombre: string };
  sede: Coordenada | null;
  fecha: string;
  jornadas: { id: string; inicio_at: string; fin_at: string | null }[];
  visitas: VisitaMapa[];
  puntos: PuntoRuta[];
  total_puntos: number;
}

export const ETIQUETA_VISITA: Record<EstadoVisita, string> = {
  enviado: "Por iniciar",
  en_ruta: "En camino",
  en_sitio: "En el punto",
  terminado: "Terminada",
  cancelado: "Cancelada",
};

/** Colores del mapa (también sirven en modo oscuro) */
export const COLOR = {
  conectado: "#16A34A",
  sinSenal: "#9CA3AF",
  ruta: "#4F46E5",
  punto: "#EA580C",
  seleccionado: "#25207E",
  sede: "#25207E",
  /** Recorrido fuera de un tramo (entre visitas o de regreso a la sede) */
  libre: "#9CA3AF",
};

/** Un color por tramo: 1 azul, 2 rojo, 3 verde... (se repiten desde el 9) */
export const COLORES_TRAMO = ["#2563EB", "#DC2626", "#16A34A", "#9333EA", "#EA580C", "#0891B2", "#DB2777", "#65A30D"];

export function colorTramo(numero: number): string {
  return COLORES_TRAMO[(Math.max(1, numero) - 1) % COLORES_TRAMO.length];
}

/**
 * Los tramos del día en orden: cada visita que se inició es un tramo numerado (1, 2, 3...).
 * Las que todavía no se inician no tienen número.
 */
export function tramosDelDia(visitas: VisitaMapa[]): { visita: VisitaMapa; numero: number; color: string }[] {
  return visitas
    .filter((v) => v.inicio_at)
    .sort((a, b) => new Date(a.inicio_at!).getTime() - new Date(b.inicio_at!).getTime())
    .map((visita, i) => ({ visita, numero: i + 1, color: colorTramo(i + 1) }));
}

/** Desde dónde salió un tramo: "la sede", la dirección, o "" si no se sabe */
export function salidaDe(v: VisitaMapa): string {
  if (v.sale_de_sede) return "la sede";
  return v.inicio_direccion?.trim() || "";
}

export interface EventoDia {
  hora: string; // ISO
  texto: string;
  numero?: number; // número del tramo
  color?: string;
  tipo: "jornada" | "salida" | "llegada" | "fin" | "cancelada";
}

/**
 * La línea de tiempo del día, en orden de hora:
 * Inició jornada → 1 Salió de la sede hacia Punto A → Llegó a Punto A → Terminó → 2 Salió... → Regresó a la sede
 */
export function lineaDeTiempo(ruta: Pick<RutaDelDia, "jornadas" | "visitas">): EventoDia[] {
  const eventos: EventoDia[] = [];
  for (const j of ruta.jornadas) {
    eventos.push({ hora: j.inicio_at, texto: "Inició la jornada", tipo: "jornada" });
    if (j.fin_at) eventos.push({ hora: j.fin_at, texto: "Regresó a la sede (terminó la jornada)", tipo: "jornada" });
  }
  for (const { visita: v, numero, color } of tramosDelDia(ruta.visitas)) {
    const desde = salidaDe(v);
    eventos.push({
      hora: v.inicio_at!,
      texto: `Salió${desde ? ` desde ${desde}` : ""} hacia ${v.punto_venta}`,
      numero,
      color,
      tipo: "salida",
    });
    if (v.llegada_at) eventos.push({ hora: v.llegada_at, texto: `Llegó a ${v.punto_venta}`, numero, color, tipo: "llegada" });
    if (v.fin_at && v.estado === "terminado") {
      eventos.push({ hora: v.fin_at, texto: `Terminó en ${v.punto_venta}`, numero, color, tipo: "fin" });
    }
    if (v.fin_at && v.estado === "cancelado") {
      eventos.push({ hora: v.fin_at, texto: `Ruta cancelada (${v.punto_venta})`, numero, color, tipo: "cancelada" });
    }
  }
  return eventos.sort((a, b) => new Date(a.hora).getTime() - new Date(b.hora).getTime());
}

/** Cómo está el técnico ahora: lo que se muestra debajo de su nombre */
export function estadoTecnico(t: TecnicoMapa, ahora = new Date()): { texto: string; color: string } {
  if (!t.en_jornada) return { texto: "Sin jornada iniciada", color: COLOR.sinSenal };
  if (!t.ultima_ubicacion) return { texto: "En jornada, aún sin ubicación", color: COLOR.sinSenal };
  const hace = haceCuanto(new Date(t.ultima_ubicacion.tomada_at), ahora);
  return t.conectado
    ? { texto: `En jornada · ubicación ${hace}`, color: COLOR.conectado }
    : { texto: `Sin señal · última ubicación ${hace}`, color: COLOR.sinSenal };
}

/** "hace 20 s", "hace 3 min", "hace 2 h" */
export function haceCuanto(fecha: Date, ahora = new Date()): string {
  const s = Math.max(0, Math.round((ahora.getTime() - fecha.getTime()) / 1000));
  if (s < 60) return `hace ${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.round(min / 60)} h`;
}

/** Hora corta de Colombia: "8:05 a. m." */
export function horaColombia(fecha: string | null | undefined): string {
  if (!fecha) return "";
  return new Date(fecha).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" });
}

/** Hoy en Colombia como "AAAA-MM-DD" (para el selector de fecha) */
export function hoyColombia(ahora = new Date()): string {
  return new Date(ahora.getTime() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Orden de la lista: primero los conectados, luego en jornada sin señal, luego el resto; por nombre */
export function ordenarTecnicos(lista: TecnicoMapa[]): TecnicoMapa[] {
  const peso = (t: TecnicoMapa) => (t.conectado ? 0 : t.en_jornada ? 1 : 2);
  return [...lista].sort((a, b) => peso(a) - peso(b) || a.nombre.localeCompare(b.nombre, "es"));
}
