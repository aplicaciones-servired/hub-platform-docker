import { getCategoriaLabel } from "../constantes/categorias";

export type EstadoTicket = "abierto" | "pendiente" | "en_proceso" | "resuelto";

/** Lo que devuelve la API por cada ticket (solo los campos que usa la app) */
export interface DatosTicket {
  id: string;
  user_id: string;
  nombre: string;
  documento: string;
  punto_venta: string;
  telefono?: string | null;
  descripcion: string;
  imagenes?: string[] | null;
  categoria?: string | null;
  reportante_nombre?: string | null;
  reportante_cedula?: string | null;
  estado: EstadoTicket;
  agente: string | null;
  tecnico_id?: string | null;
  en_area_desarrollo?: boolean;
  solucion: string | null;
  solucion_imagenes?: string[] | null;
  created_at: string;
  updated_at: string;
  fecha_cierre?: string | null;
}

export const ETIQUETA_ESTADO: Record<EstadoTicket, string> = {
  abierto: "Abierto",
  pendiente: "Pendiente",
  en_proceso: "En proceso",
  resuelto: "Resuelto",
};

/** Un ticket de soporte, con las reglas que la app necesita saber */
export class Ticket {
  constructor(private readonly datos: DatosTicket) {}

  static desde(datos: DatosTicket): Ticket {
    return new Ticket(datos);
  }

  get id(): string {
    return this.datos.id;
  }
  /** Igual que en el dashboard: #TK- y los últimos 8 caracteres del id */
  get codigo(): string {
    return `#TK-${this.datos.id.replace(/-/g, "").slice(-8).toUpperCase()}`;
  }
  /** Igual que la columna "Asunto" del dashboard: el inicio de la descripción */
  get asunto(): string {
    const d = this.datos.descripcion.trim();
    return d.length > 60 ? d.slice(0, 60) + "…" : d;
  }
  /** Tipo de problema, con el mismo texto que el dashboard */
  get tipo(): string {
    return getCategoriaLabel(this.datos.categoria);
  }
  get descripcion(): string {
    return this.datos.descripcion;
  }
  get puntoVenta(): string {
    return this.datos.punto_venta;
  }
  get codigoPunto(): string {
    return this.datos.documento;
  }
  get solicitante(): string {
    return this.datos.reportante_nombre || this.datos.nombre;
  }
  get cedulaSolicitante(): string | null {
    return this.datos.reportante_cedula || null;
  }
  get telefono(): string | null {
    return this.datos.telefono || null;
  }
  get estado(): EstadoTicket {
    return this.datos.estado;
  }
  get etiquetaEstado(): string {
    return ETIQUETA_ESTADO[this.datos.estado];
  }
  get tecnicoId(): string | null {
    return this.datos.tecnico_id ?? null;
  }
  get tecnicoNombre(): string | null {
    return this.datos.agente;
  }
  /** Quién lo tiene, visto por el técnico que usa la app */
  asignadoA(usuarioId: string): string {
    if (this.esDe(usuarioId)) return "Tú";
    if (!this.datos.tecnico_id) return "Sin asignar";
    return this.datos.agente || "Otro técnico";
  }
  get fotos(): string[] {
    return this.datos.imagenes ?? [];
  }
  get solucion(): string | null {
    return this.datos.solucion;
  }
  get fotosSolucion(): string[] {
    return this.datos.solucion_imagenes ?? [];
  }
  get creado(): Date {
    return new Date(this.datos.created_at);
  }
  get enAreaDesarrollo(): boolean {
    return this.datos.en_area_desarrollo === true;
  }

  get estaResuelto(): boolean {
    return this.datos.estado === "resuelto";
  }
  get sinAsignar(): boolean {
    return !this.datos.tecnico_id;
  }
  esDe(usuarioId: string): boolean {
    return this.datos.tecnico_id === usuarioId;
  }

  /** En la app, un técnico solo toma tickets que nadie tiene (reasignar se hace desde el dashboard) */
  puedeTomar(): boolean {
    return !this.estaResuelto && !this.enAreaDesarrollo && this.sinAsignar;
  }
  /** Solo el técnico asignado cambia el estado o resuelve (la API exige lo mismo) */
  puedeGestionar(usuarioId: string): boolean {
    return this.esDe(usuarioId) && !this.estaResuelto && !this.enAreaDesarrollo;
  }
  /** Estados a los que puede pasar el técnico asignado (resolver va aparte porque pide la solución) */
  estadosSiguientes(): EstadoTicket[] {
    return (["pendiente", "en_proceso"] as EstadoTicket[]).filter((e) => e !== this.datos.estado);
  }
}
