import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import { desplazamientos } from "../../db/schema";
import { logger } from "../../lib/logger";
import { avisarSeguimiento } from "./eventos";

/**
 * Cuando un ticket se resuelve (desde el panel o desde la app), su visita abierta se cierra sola:
 * - si el técnico ya estaba en el punto → "terminado"
 * - si todavía no había llegado → "cancelado" (ya no hace falta ir)
 * Si algo falla solo se registra: nunca debe impedir resolver el ticket.
 */
export async function cerrarVisitasDelTicket(incidentId: string): Promise<void> {
  try {
    const ahora = new Date();
    await db
      .update(desplazamientos)
      .set({ estado: "terminado", fin_at: ahora })
      .where(and(eq(desplazamientos.incident_id, incidentId), eq(desplazamientos.estado, "en_sitio")));
    await db
      .update(desplazamientos)
      .set({ estado: "cancelado", fin_at: ahora })
      .where(and(eq(desplazamientos.incident_id, incidentId), inArray(desplazamientos.estado, ["enviado", "en_ruta"])));
    avisarSeguimiento({ tipo: "visita", tecnico_id: null }); // el mapa muestra "Resolvió" al instante
  } catch (error) {
    logger.warn("Cerrar visitas del ticket falló", { incidentId, error: (error as Error).message });
  }
}
