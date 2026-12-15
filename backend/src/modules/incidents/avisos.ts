import { eq } from "drizzle-orm";
import { db } from "../../db";
import { messages, pushTokens } from "../../db/schema";
import { logger } from "../../lib/logger";
import { sendExpoPush } from "./incidents.controller";

// Tipos de aviso que le llegan al punto en Inicio (la app los pinta distinto)
export type TipoAviso = "informativo" | "pide_respuesta" | "resuelto" | "escalado";

/** "TK-1A2B3C4D": el código corto del ticket que ve el punto */
export function codigoCorto(ticketId: string): string {
  return ticketId.replace(/-/g, "").slice(-8).toUpperCase();
}

/** Texto recortado para el aviso: "hola, necesito..." */
function recortar(texto: string, max = 120): string {
  const limpio = texto.replace(/\s+/g, " ").trim();
  return limpio.length > max ? `${limpio.slice(0, max - 1)}…` : limpio;
}

/**
 * Deja un aviso para el punto (sale en Inicio) y, si se pide, le manda una notificación al celular.
 * Si algo falla solo se registra en el log: un aviso nunca debe tumbar la acción que lo generó.
 */
export async function avisarAlPunto(opciones: {
  userId: string;
  ticketId: string;
  tipo: TipoAviso;
  texto: string;
  push?: { titulo: string; cuerpo: string };
}): Promise<void> {
  const { userId, ticketId, tipo, texto, push } = opciones;
  try {
    await db.insert(messages).values({
      user_id: userId,
      content: texto,
      is_bot: true,
      metadata: { ticketId, tipo },
    });

    if (push) {
      const tokens = await db.select({ token: pushTokens.token }).from(pushTokens).where(eq(pushTokens.user_id, userId));
      if (tokens.length > 0) {
        await sendExpoPush(
          tokens.map((t) => ({
            to: t.token,
            sound: "default" as const,
            title: push.titulo,
            body: push.cuerpo,
            data: { incidentId: ticketId },
          }))
        );
      }
    }
  } catch (error) {
    logger.error("Aviso al punto error", { tipo, error: (error as Error).message });
  }
}

/** Aviso por un mensaje del equipo en el chat: "pide respuesta" (con notificación) o informativo */
export async function avisarMensajeDelEquipo(userId: string, ticketId: string, texto: string, pideRespuesta: boolean) {
  const codigo = codigoCorto(ticketId);
  if (pideRespuesta) {
    await avisarAlPunto({
      userId,
      ticketId,
      tipo: "pide_respuesta",
      texto: `Soporte necesita tu respuesta en el ticket #TK-${codigo}: "${recortar(texto)}"`,
      push: { titulo: "Te piden una respuesta", cuerpo: `Ticket #TK-${codigo}: ${recortar(texto, 80)}` },
    });
  } else {
    await avisarAlPunto({
      userId,
      ticketId,
      tipo: "informativo",
      texto: `Tienes un mensaje nuevo en el ticket #TK-${codigo}: "${recortar(texto)}"`,
    });
  }
}
