export type TipoMensaje = "solicitud" | "mensaje" | "nota_interna" | "solucion" | "observacion" | "aviso";

/** Lo que devuelve GET /incidents/:id/mensajes por cada mensaje */
export interface DatosMensaje {
  id: string;
  tipo: TipoMensaje;
  autor: string;
  lado: "punto" | "equipo";
  es_mio: boolean;
  interno: boolean;
  requiere_respuesta: boolean;
  texto: string;
  imagenes: string[];
  fecha: string;
  editado: boolean;
}

/** Un mensaje del chat de Seguimiento */
export class Mensaje {
  constructor(private readonly datos: DatosMensaje) {}

  static desde(datos: DatosMensaje): Mensaje {
    return new Mensaje(datos);
  }

  get id(): string {
    return this.datos.id;
  }
  get autor(): string {
    return this.datos.autor;
  }
  get texto(): string {
    return this.datos.texto;
  }
  get fotos(): string[] {
    return this.datos.imagenes ?? [];
  }
  get fecha(): Date {
    return new Date(this.datos.fecha);
  }
  get esMio(): boolean {
    return this.datos.es_mio;
  }
  get esDelPunto(): boolean {
    return this.datos.lado === "punto";
  }
  get esNotaInterna(): boolean {
    return this.datos.interno;
  }
  get esSolucion(): boolean {
    return this.datos.tipo === "solucion";
  }
  get pideRespuesta(): boolean {
    return this.datos.requiere_respuesta;
  }
  get fueEditado(): boolean {
    return this.datos.editado;
  }
  /** Los avisos del sistema (cambios de estado, asignaciones) se muestran centrados, como en el dashboard */
  get esAviso(): boolean {
    return this.datos.tipo === "aviso";
  }
  /** El reporte con el que el punto abrió el ticket */
  get esSolicitud(): boolean {
    return this.datos.tipo === "solicitud";
  }
  /** Mis mensajes y los del equipo van a la derecha; los del punto, a la izquierda */
  get aLaDerecha(): boolean {
    return !this.esDelPunto;
  }
}
