import { formatTicketId } from "./utils";

// Seguimiento de técnicos (TecniRuta): tipos y ayudas del módulo "Seguimiento" del panel.
// El técnico no se rastrea en la sede: su recorrido empieza con el primer "Iniciar ruta" y termina al llegar a la sede.
// (En la API el recorrido se llama "jornada".)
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
  /** rumbo: hacia dónde iba o miraba (grados, 0 = norte), para el cono del mapa. null si no se sabe. */
  ultima_ubicacion: { lat: number; lng: number; precision_m: number | null; rumbo?: number | null; tomada_at: string } | null;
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
  /** Cono de dirección (azul tipo Google Maps) */
  cono: "#3B82F6",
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

/** Número del ticket igual que en la tabla de Tickets: "#TK-1A2B3C4D" */
export function codigoTicket(incidentId: string): string {
  return formatTicketId(incidentId);
}

/** "45 min", "1 h 05 min", "menos de 1 min" */
export function formatoDuracion(ms: number): string {
  const min = Math.round(Math.max(0, ms) / 60000);
  if (min < 1) return "menos de 1 min";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h ${String(min % 60).padStart(2, "0")} min`;
}

const msEntre = (desde: string | null | undefined, hasta: string | null | undefined) =>
  desde && hasta ? Math.max(0, new Date(hasta).getTime() - new Date(desde).getTime()) : 0;

/** Tiempo resolviendo un ticket: de "Llegué al punto" a resolverlo (null si todavía no se resolvió) */
export function tiempoResolviendo(v: VisitaMapa): number | null {
  return v.estado === "terminado" && v.llegada_at && v.fin_at ? msEntre(v.llegada_at, v.fin_at) : null;
}

/** Totales del día: recorrido completo, en camino (salida → llegada) y resolviendo (llegada → resuelto) */
export function totalesDelDia(
  ruta: Pick<RutaDelDia, "jornadas" | "visitas">,
  ahora = new Date()
): { recorrido: number; enCamino: number; resolviendo: number } {
  const recorrido = ruta.jornadas.reduce((s, j) => s + msEntre(j.inicio_at, j.fin_at ?? ahora.toISOString()), 0);
  const enCamino = ruta.visitas.reduce((s, v) => s + msEntre(v.inicio_at, v.llegada_at), 0);
  const resolviendo = ruta.visitas.reduce((s, v) => s + (tiempoResolviendo(v) ?? 0), 0);
  return { recorrido, enCamino, resolviendo };
}

export interface EventoDia {
  hora: string; // ISO
  texto: string;
  numero?: number; // número del tramo
  color?: string;
  tipo: "sede" | "salida" | "llegada" | "fin" | "cancelada";
}

/**
 * La línea de tiempo del día, en orden de hora:
 * 1 Salió desde la sede hacia Punto A → Llegó a Punto A → Resolvió #TK (tardó 40 min) → 2 Salió... → Llegó a la sede
 */
export function lineaDeTiempo(ruta: Pick<RutaDelDia, "jornadas" | "visitas">): EventoDia[] {
  const eventos: EventoDia[] = [];
  // El recorrido empieza con la primera salida (ya es un evento); solo se anota la llegada a la sede
  for (const j of ruta.jornadas) {
    if (j.fin_at) eventos.push({ hora: j.fin_at, texto: "Llegó a la sede (terminó el recorrido)", tipo: "sede" });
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
      const tardo = tiempoResolviendo(v);
      eventos.push({
        hora: v.fin_at,
        texto: `Resolvió ${codigoTicket(v.incident_id)}${tardo != null ? ` (tardó ${formatoDuracion(tardo)})` : ""}`,
        numero,
        color,
        tipo: "fin",
      });
    }
    if (v.fin_at && v.estado === "cancelado") {
      eventos.push({ hora: v.fin_at, texto: `Ruta cancelada (${v.punto_venta})`, numero, color, tipo: "cancelada" });
    }
  }
  return eventos.sort((a, b) => new Date(a.hora).getTime() - new Date(b.hora).getTime());
}

/** El recorrido de UN ticket dentro del día: desde que salió hacia el punto hasta la siguiente salida (o la sede) */
export interface RecorridoTicket {
  visita: VisitaMapa;
  numero: number;
  color: string;
  /** Desde cuándo y hasta cuándo son suyos los puntos del mapa (hasta = null: todavía sigue) */
  desde: string;
  hasta: string | null;
  /** Los pasos de este ticket (salió, llegó, resolvió y, si fue el último, llegó a la sede) */
  eventos: EventoDia[];
  /** Es el que va ahora (en camino, en el punto o regresando a la sede) */
  actual: boolean;
  enCamino: number;
  resolviendo: number | null;
}

/**
 * Agrupa el día por ticket, para no ver todas las líneas encima en el mapa:
 * cada ticket lleva sus pasos y el regreso a la sede queda con el último que resolvió.
 */
export function recorridosPorTicket(ruta: Pick<RutaDelDia, "jornadas" | "visitas">, ahora = new Date()): RecorridoTicket[] {
  const tramos = tramosDelDia(ruta.visitas);
  const todos = lineaDeTiempo(ruta);
  return tramos.map(({ visita: v, numero, color }, i) => {
    const desde = v.inicio_at!;
    const siguiente = tramos[i + 1]?.visita.inicio_at ?? null;
    // La llegada a la sede que viene después de este ticket (y antes del siguiente) es parte de su recorrido
    const sede = ruta.jornadas
      .map((j) => j.fin_at)
      .filter((f): f is string => !!f && f >= desde && (!siguiente || f < siguiente))
      .sort()[0];
    const hasta = siguiente ?? sede ?? null;
    const eventos = todos.filter(
      (e) => (e.numero === numero && e.tipo !== "sede") || (e.tipo === "sede" && sede != null && e.hora === sede)
    );
    const recorridoAbierto = ruta.jornadas.some((j) => !j.fin_at);
    const enCurso = v.estado === "en_ruta" || v.estado === "en_sitio";
    return {
      visita: v,
      numero,
      color,
      desde,
      hasta,
      eventos,
      // Va en este ticket, o ya lo resolvió y viene de regreso a la sede (es el último y el recorrido sigue abierto)
      actual: enCurso || (i === tramos.length - 1 && recorridoAbierto && hasta == null),
      enCamino: v.inicio_at ? Math.max(0, new Date(v.llegada_at ?? ahora.toISOString()).getTime() - new Date(v.inicio_at).getTime()) : 0,
      resolviendo: tiempoResolviendo(v),
    };
  });
}

/** El ticket que se muestra por defecto: el que va ahora o, si no hay, el último del día */
export function recorridoPorDefecto(recorridos: RecorridoTicket[]): RecorridoTicket | null {
  return recorridos.find((r) => r.actual) ?? recorridos[recorridos.length - 1] ?? null;
}

/** ¿Este punto del mapa es del recorrido de ese ticket? */
export function puntoDelRecorrido(p: { tomada_at: string }, r: Pick<RecorridoTicket, "desde" | "hasta">): boolean {
  const t = new Date(p.tomada_at).getTime();
  return t >= new Date(r.desde).getTime() && (r.hasta == null || t <= new Date(r.hasta).getTime());
}

/** Cómo está el técnico ahora: lo que se muestra debajo de su nombre */
export function estadoTecnico(t: TecnicoMapa, ahora = new Date()): { texto: string; color: string } {
  if (!t.en_jornada) return { texto: "En la sede", color: COLOR.sinSenal };
  if (!t.ultima_ubicacion) return { texto: "En ruta, aún sin ubicación", color: COLOR.sinSenal };
  const hace = haceCuanto(new Date(t.ultima_ubicacion.tomada_at), ahora);
  return t.conectado
    ? { texto: `En ruta · ubicación ${hace}`, color: COLOR.conectado }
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

// ─────────────── Puntos de venta en el mapa ───────────────

/** De dónde salió la ubicación del punto: Llegué (provisional), 3 min en el sitio (confirmado) o a mano */
export type OrigenPunto = "llegue" | "permanencia" | "manual";

/** Un punto de venta: el número de sucursal y el nombre salen de su cuenta. Sin lat/lng = todavía no se sabe dónde queda. */
export interface PuntoVenta {
  user_id: string;
  sucursal: string;
  nombre: string;
  lat: number | null;
  lng: number | null;
  origen: OrigenPunto | null;
  actualizada_at?: string | null;
  actualizada_por?: string | null;
}

export const ORIGEN_PUNTO: Record<OrigenPunto, { etiqueta: string; color: string }> = {
  llegue: { etiqueta: "Provisional", color: "#9CA3AF" },
  permanencia: { etiqueta: "Confirmado", color: "#16A34A" },
  manual: { etiqueta: "Ajustado a mano", color: "#2563EB" },
};

/** "315 · La Virgen" */
export function nombrePunto(p: Pick<PuntoVenta, "sucursal" | "nombre">): string {
  return `${p.sucursal} · ${p.nombre}`;
}

/** "Confirmado el 29/12 por Andrés" (o solo el estado si no hay fecha) */
export function detallePunto(p: Pick<PuntoVenta, "origen" | "actualizada_at" | "actualizada_por">): string {
  if (!p.origen) return "Sin ubicación";
  const estado = ORIGEN_PUNTO[p.origen].etiqueta;
  if (!p.actualizada_at) return estado;
  const dia = new Date(p.actualizada_at).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit" });
  return `${estado} el ${dia}${p.actualizada_por ? ` por ${p.actualizada_por}` : ""}`;
}
