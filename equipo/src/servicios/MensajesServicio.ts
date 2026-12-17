import { ApiCliente } from "./ApiCliente";
import { Mensaje, type DatosMensaje } from "../modelos/Mensaje";

export interface Conversacion {
  mensajes: Mensaje[];
  puedeEscribir: boolean;
  motivo: string | null;
}

/** Chat de Seguimiento de un ticket */
export class MensajesServicio {
  constructor(private readonly api: ApiCliente = ApiCliente.get()) {}

  async listar(ticketId: string): Promise<Conversacion> {
    const r = await this.api.get<{ mensajes: DatosMensaje[]; puede_escribir: boolean; motivo: string | null }>(
      `/incidents/${ticketId}/mensajes`
    );
    return { mensajes: r.mensajes.map(Mensaje.desde), puedeEscribir: r.puede_escribir, motivo: r.motivo };
  }

  async enviar(
    ticketId: string,
    datos: { texto: string; fotos: string[]; interno: boolean; pedirRespuesta: boolean }
  ): Promise<void> {
    await this.api.post(`/incidents/${ticketId}/mensajes`, {
      texto: datos.texto.trim(),
      imagenes: datos.fotos,
      interno: datos.interno,
      requiere_respuesta: !datos.interno && datos.pedirRespuesta,
    });
  }
}
