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

export interface RutaDelDia {
  tecnico: { id: string; nombre: string };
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
};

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
