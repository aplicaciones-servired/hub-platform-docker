import { EventEmitter } from "node:events";
import type { Request, Response } from "express";
import { logger } from "../../lib/logger";

/**
 * Tiempo real del mapa del coordinador (Server-Sent Events).
 *
 * En vez de que el panel pregunte cada pocos segundos, el servidor le AVISA en cuanto pasa algo:
 * llega una ubicación, el técnico sale, llega o resuelve, o termina el recorrido.
 * El aviso es corto (qué técnico y qué pasó); el panel vuelve a pedir solo lo de ese técnico.
 *
 * Funciona con un solo contenedor de la API (como está hoy). Si algún día hay varios,
 * los avisos se tendrían que repartir entre ellos (por ejemplo con Redis).
 */

/** ubicacion: se movió · visita: cambió de paso · recorrido: terminó · rumbo: giró el celular · punto: cambió un punto de venta */
export type TipoEventoSeguimiento = "ubicacion" | "visita" | "recorrido" | "rumbo" | "punto";

export interface EventoSeguimiento {
  tipo: TipoEventoSeguimiento;
  /** El técnico al que le pasó algo (null = puede ser cualquiera: el panel recarga todo) */
  tecnico_id: string | null;
  /** Para "ubicacion": dónde está ahora, para mover el círculo sin esperar la recarga */
  punto?: { lat: number; lng: number; rumbo?: number | null; tomada_at: string };
  /** Para "rumbo": hacia dónde mira ahora (0 a 359), para girar el cono sin recargar nada */
  rumbo?: number;
}

const bus = new EventEmitter();
// Cada coordinador con el mapa abierto es un oyente; se sube el límite para que Node no avise por "fuga"
bus.setMaxListeners(200);

/** Avisa a todos los paneles abiertos. Nunca falla hacia afuera: el aviso es un extra, no debe romper la acción. */
export function avisarSeguimiento(evento: EventoSeguimiento): void {
  try {
    bus.emit("evento", evento);
  } catch (error) {
    logger.warn("Aviso de seguimiento falló", { error: (error as Error).message });
  }
}

/** Cuántos paneles están escuchando (para las pruebas y el diagnóstico) */
export function oyentesSeguimiento(): number {
  return bus.listenerCount("evento");
}

/** Cada cuánto se manda un "latido" para que nginx, Cloudflare o el navegador no cierren la conexión quieta */
const LATIDO_MS = 25_000;

/** GET /api/seguimiento/eventos: el panel queda conectado y recibe los avisos al instante */
export function eventosSeguimiento(req: Request, res: Response): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // que nginx no guarde los avisos en su búfer
  res.flushHeaders?.();
  // Si se corta, el navegador se reconecta solo a los 3 s
  res.write("retry: 3000\n\n");

  const enviar = (evento: EventoSeguimiento) => {
    res.write(`data: ${JSON.stringify(evento)}\n\n`);
  };
  const latido = setInterval(() => res.write(": latido\n\n"), LATIDO_MS);
  bus.on("evento", enviar);

  req.on("close", () => {
    clearInterval(latido);
    bus.off("evento", enviar);
  });
}
