export type IncidentUrgency = "baja" | "media" | "alta";
export type IncidentStatus = "abierto" | "pendiente" | "en_proceso" | "resuelto";

export interface Incident {
  id: string;
  user_id: string;
  nombre: string;
  documento: string;
  punto_venta: string;
  telefono: string;
  descripcion: string;
  imagenes?: string[] | null;
  categoria?: string | null;
  reportante_nombre?: string | null;
  reportante_cedula?: string | null;
  urgencia: IncidentUrgency;
  estado: IncidentStatus;
  agente: string | null;
  tecnico_id?: string | null;
    en_area_desarrollo?: boolean;
  devuelto_desarrollo?: boolean;
  atendido_por_id?: string | null;
    atendido_por_nombre?: string | null;
  // Técnico que lo mandó al Área de Desarrollo (sale preseleccionado al devolver)
  tecnico_envio_id?: string | null;
  // Ruta (se resuelve en persona): estado de la última visita, o null si no es de ruta
  ruta_estado?: "enviado" | "en_ruta" | "en_sitio" | "terminado" | "cancelado" | null;
  solucion: string | null;
  imagen_url: string | null;
  cerrado_por: string | null;
  cerrado_por_nombre: string | null;
  fecha_cierre: string | null;
  created_at: string;
  updated_at: string;
  comments?: IncidentComment[];
}

export interface IncidentComment {
  id: string;
  incident_id: string;
  autor: string;
  texto: string;
  fecha: string;
}

export interface CreateIncidentInput {
  nombre: string;
  documento: string;
  punto_venta: string;
  telefono?: string;
  descripcion: string;
  urgencia?: IncidentUrgency;
}

export interface UpdateIncidentInput {
  estado?: IncidentStatus;
  agente?: string;
  tecnico_id?: string | null;
  solucion?: string;
  /** Fotos adjuntas al resolver (llaves de MinIO) */
  solucion_imagenes?: string[] | null;
  imagen_url?: string | null;
}
