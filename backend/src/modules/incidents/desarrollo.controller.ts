import { Request, Response } from "express";
import { and, eq, isNull, ne } from "drizzle-orm";
import { db } from "../../db";
import { incidents, incidentComments, incidentAsignaciones, users, messages, pushTokens } from "../../db/schema";
import { logger } from "../../lib/logger";
import { isAdminRole } from "../../middlewares/admin";
import { sendExpoPush } from "./incidents.controller";
import { TIPO_ENVIO_DESARROLLO } from "./mensajes.controller";

// Área de Desarrollo (fase 2C).
// Los desarrolladores trabajan como un equipo: el ticket se envía al ÁREA,
// nunca a un desarrollador por nombre. Cualquiera de ellos puede escribir.

export const AREA_DESARROLLO = "Área de Desarrollo";
export const TIPO_DEVOLUCION = "devolucion_area"; // máximo 20 letras (columna tipo)

async function buscarTicket(id: string) {
  const [ticket] = await db
    .select()
    .from(incidents)
    .where(and(eq(incidents.id, id), isNull(incidents.deleted_at)))
    .limit(1);
  return ticket;
}

async function nombreDe(userId: string, porDefecto: string): Promise<string> {
  const [fila] = await db.select({ nombre: users.nombre }).from(users).where(eq(users.id, userId)).limit(1);
  return fila?.nombre || porDefecto;
}

/** POST /incidents/:id/desarrollo  body: { motivo }  (admin o técnico) */
export async function enviarADesarrollo(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const user = req.user!;
    const { motivo } = req.body as { motivo: string };

    if (!isAdminRole(user.rol)) {
      res.status(403).json({ error: "Solo un administrador o técnico puede enviar tickets al Área de Desarrollo" });
      return;
    }

    const ticket = await buscarTicket(id);
    if (!ticket) {
      res.status(404).json({ error: "Incidente no encontrado" });
      return;
    }
    if (ticket.estado === "resuelto") {
      res.status(400).json({ error: "El ticket ya está resuelto" });
      return;
    }
    if (ticket.en_area_desarrollo) {
      res.status(400).json({ error: "El ticket ya está en el Área de Desarrollo" });
      return;
    }

    const nombre = await nombreDe(user.userId, user.documento);

    await db.transaction(async (tx) => {
      // Sin técnico: el ticket queda a cargo del área completa
      await tx
        .update(incidents)
        .set({
          en_area_desarrollo: true,
          devuelto_desarrollo: false,
          atendido_por_id: null,
          tecnico_id: null,
          agente: AREA_DESARROLLO,
          // Queda Abierto hasta que un desarrollador lo tome (al escribir pasa a En proceso)
          estado: "abierto",
          updated_at: new Date(),
        })
        .where(eq(incidents.id, id));

      await tx.insert(incidentAsignaciones).values({
        incident_id: id,
        de_usuario_id: ticket.tecnico_id,
        a_usuario_id: null,
        asignado_por_id: user.userId,
        tipo: TIPO_ENVIO_DESARROLLO,
        motivo,
      });

      await tx.insert(incidentComments).values([
        // Nota interna: quién lo envió y por qué (el punto no la ve)
        {
          incident_id: id,
          autor: nombre,
          autor_id: user.userId,
          texto: `Envió el ticket al Área de Desarrollo. Motivo: ${motivo}`,
          tipo: "nota_interna",
          interno: true,
        },
        // Aviso para el punto, sin nombres
        {
          incident_id: id,
          autor: "Soporte",
          autor_id: null,
          texto: "Tu ticket fue escalado al Área de Desarrollo. Seguimos atendiendo tu caso.",
          tipo: "aviso",
          interno: false,
        },
      ]);
    });

    res.json({ message: "Ticket enviado al Área de Desarrollo" });
  } catch (error) {
    logger.error("Enviar a desarrollo error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al enviar el ticket al Área de Desarrollo" });
  }
}

/** POST /incidents/:id/devolver  body: { motivo }  (desarrollador o admin) */
export async function devolverDeDesarrollo(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const user = req.user!;
    const { motivo } = req.body as { motivo: string };

    if (user.rol !== "desarrollador" && user.rol !== "admin") {
      res.status(403).json({ error: "Solo el Área de Desarrollo puede devolver tickets" });
      return;
    }

    const ticket = await buscarTicket(id);
    if (!ticket) {
      res.status(404).json({ error: "Incidente no encontrado" });
      return;
    }
    if (!ticket.en_area_desarrollo) {
      res.status(400).json({ error: "El ticket no está en el Área de Desarrollo" });
      return;
    }
    if (ticket.estado === "resuelto") {
      res.status(400).json({ error: "El ticket ya está resuelto" });
      return;
    }

    const nombre = await nombreDe(user.userId, user.documento);

    await db.transaction(async (tx) => {
      // Vuelve a "Sin asignar", marcado "Devuelto por Desarrollo", para que lo asignen de nuevo
      await tx
        .update(incidents)
        .set({
          en_area_desarrollo: false,
          devuelto_desarrollo: true,
          atendido_por_id: null,
          tecnico_id: null,
          agente: null,
          // Sin responsable: vuelve a Abierto hasta que lo asignen
          estado: "abierto",
          updated_at: new Date(),
        })
        .where(eq(incidents.id, id));

      await tx.insert(incidentAsignaciones).values({
        incident_id: id,
        de_usuario_id: null,
        a_usuario_id: null,
        asignado_por_id: user.userId,
        tipo: TIPO_DEVOLUCION,
        motivo,
      });

      await tx.insert(incidentComments).values({
        incident_id: id,
        autor: nombre,
        autor_id: user.userId,
        texto: `Devolvió el ticket desde el Área de Desarrollo. Motivo: ${motivo}`,
        tipo: "nota_interna",
        interno: true,
      });
    });

    res.json({ message: "Ticket devuelto" });
  } catch (error) {
    logger.error("Devolver ticket error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al devolver el ticket" });
  }
}

/** POST /incidents/:id/resolver-desarrollo  body: { solucion }  (desarrollador) */
export async function resolverDesarrollo(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const user = req.user!;
    const { solucion } = req.body as { solucion: string };

    if (user.rol !== "desarrollador") {
      res.status(403).json({ error: "Solo el Área de Desarrollo usa esta opción" });
      return;
    }

    const ticket = await buscarTicket(id);
    if (!ticket) {
      res.status(404).json({ error: "Incidente no encontrado" });
      return;
    }
    if (!ticket.en_area_desarrollo) {
      res.status(403).json({ error: "Solo puedes resolver tickets que están en el Área de Desarrollo" });
      return;
    }

    // Queda en el área (en_area_desarrollo sigue en true): así cuenta como resuelto por el Área de Desarrollo
    const [actualizado] = await db
      .update(incidents)
      .set({
        estado: "resuelto",
        solucion,
        cerrado_por: user.userId,
        fecha_cierre: new Date(),
        updated_at: new Date(),
      })
      .where(and(eq(incidents.id, id), ne(incidents.estado, "resuelto")))
      .returning();

    if (!actualizado) {
      res.status(400).json({ error: "El ticket ya está resuelto" });
      return;
    }

    // Avisar al punto, igual que cuando lo resuelve un técnico
    try {
      const shortId = id.replace(/-/g, "").slice(-8).toUpperCase();
      await db.insert(messages).values({
        user_id: actualizado.user_id,
        content: `Tu reporte #TK-${shortId} fue resuelto.\n\n**Solución:** ${solucion}`,
        is_bot: true,
        metadata: { ticketId: actualizado.id },
      });
      const tokens = await db
        .select({ token: pushTokens.token })
        .from(pushTokens)
        .where(eq(pushTokens.user_id, actualizado.user_id));
      if (tokens.length > 0) {
        await sendExpoPush(
          tokens.map((t) => ({
            to: t.token,
            sound: "default" as const,
            title: "Ticket resuelto",
            body: `Tu ticket #TK-${shortId} ha sido resuelto. Solución: ${solucion}`,
            data: { incidentId: id },
          }))
        );
      }
    } catch (notifyErr) {
      logger.error("Resolved notification error", { error: (notifyErr as Error).message });
    }

    res.json(actualizado);
  } catch (error) {
    logger.error("Resolver desarrollo error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al resolver el ticket" });
  }
}