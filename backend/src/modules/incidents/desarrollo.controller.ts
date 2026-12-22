import { Request, Response } from "express";
import { and, eq, isNull, ne } from "drizzle-orm";
import { db } from "../../db";
import { incidents, incidentComments, incidentAsignaciones, users, messages, pushTokens } from "../../db/schema";
import { logger } from "../../lib/logger";
import { isAdminRole, hasFullAccess } from "../../middlewares/admin";
import { sendExpoPush } from "./incidents.controller";
import { TIPO_ENVIO_DESARROLLO } from "./mensajes.controller";
import { avisarAlPunto, codigoCorto } from "./avisos";
import { notificarCorreoDesarrollo } from "../../lib/mailer";
import { cerrarVisitasDelTicket } from "../seguimiento/cerrar-visitas";

// Área de Desarrollo (fase 2C).
// El ticket se envía al ÁREA, nunca a un desarrollador por nombre.
// Llega "Sin asignar": un desarrollador lo TOMA y solo él escribe, resuelve o lo devuelve.
// Si no puede seguir, lo SUELTA para que otro lo tome (el admin también puede soltarlo).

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

/**
 * ¿Este usuario trabaja el ticket del área? Devuelve null si sí, o el motivo si no.
 * El admin siempre puede; un desarrollador, solo si él lo tomó.
 */
export function motivoNoTieneElTicket(
  atendidoPorId: string | null,
  user: { userId: string; rol: string; documento?: string }
): string | null {
  if (hasFullAccess(user)) return null;
  if (!atendidoPorId) return "Primero toma el ticket";
  if (atendidoPorId !== user.userId) return "Este ticket lo tiene otro desarrollador";
  return null;
}

/** POST /incidents/:id/desarrollo  body: { motivo }  (admin o técnico) */
export async function enviarADesarrollo(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const user = req.user!;
    const { motivo } = req.body as { motivo: string };

    if (!isAdminRole(user.rol) && !hasFullAccess(user)) {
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
          // Queda Abierto y "Sin asignar" hasta que un desarrollador lo tome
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

    // Aviso en Inicio (sin notificación al celular)
    await avisarAlPunto({
      userId: ticket.user_id,
      ticketId: id,
      tipo: "escalado",
      texto: `Tu ticket #TK-${codigoCorto(id)} pasó al Área de Desarrollo. Seguimos atendiendo tu caso.`,
    });

    await notificarCorreoDesarrollo({
      ticket,
      motivo,
      enviadoPor: nombre,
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
    const { motivo, tecnico_id } = req.body as { motivo: string; tecnico_id: string };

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
    const sinPermiso = motivoNoTieneElTicket(ticket.atendido_por_id, user);
    if (sinPermiso) {
      res.status(403).json({ error: sinPermiso });
      return;
    }

    // El técnico que lo recibe: debe existir y estar activo
    const [tecnico] = await db
      .select({ id: users.id, nombre: users.nombre })
      .from(users)
      .where(and(eq(users.id, tecnico_id), eq(users.rol, "tecnico"), eq(users.estado, "activo"), isNull(users.deleted_at)))
      .limit(1);
    if (!tecnico) {
      res.status(400).json({ error: "Elige un técnico activo para devolverle el ticket" });
      return;
    }

    const nombre = await nombreDe(user.userId, user.documento);

    await db.transaction(async (tx) => {
      // Sale del área asignado al técnico elegido, marcado "Devuelto por Desarrollo".
      // Al tener responsable pasa a En proceso (misma regla que al asignar). Pendiente se queda.
      await tx
        .update(incidents)
        .set({
          en_area_desarrollo: false,
          devuelto_desarrollo: true,
          atendido_por_id: null,
          tecnico_id: tecnico.id,
          agente: tecnico.nombre,
          estado: ticket.estado === "pendiente" ? "pendiente" : "en_proceso",
          updated_at: new Date(),
        })
        .where(eq(incidents.id, id));

      await tx.insert(incidentAsignaciones).values({
        incident_id: id,
        de_usuario_id: ticket.atendido_por_id,
        a_usuario_id: tecnico.id,
        asignado_por_id: user.userId,
        tipo: TIPO_DEVOLUCION,
        motivo,
      });

      await tx.insert(incidentComments).values({
        incident_id: id,
        autor: nombre,
        autor_id: user.userId,
        texto: `Devolvió el ticket desde el Área de Desarrollo a ${tecnico.nombre}. Motivo: ${motivo}`,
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
    const { solucion, solucion_imagenes } = req.body as { solucion: string; solucion_imagenes?: string[] };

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
    const sinPermiso = motivoNoTieneElTicket(ticket.atendido_por_id, user);
    if (sinPermiso) {
      res.status(403).json({ error: sinPermiso });
      return;
    }

    // Queda en el área (en_area_desarrollo sigue en true): así cuenta como resuelto por el Área de Desarrollo
    const [actualizado] = await db
      .update(incidents)
      .set({
        estado: "resuelto",
        solucion,
        solucion_imagenes: solucion_imagenes ?? null,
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

    // Si tenía una visita abierta, se cierra sola
    await cerrarVisitasDelTicket(id);

    // Avisar al punto, igual que cuando lo resuelve un técnico
    try {
      const shortId = id.replace(/-/g, "").slice(-8).toUpperCase();
      await db.insert(messages).values({
        user_id: actualizado.user_id,
        content: `Tu reporte #TK-${shortId} fue resuelto.\n\n**Solución:** ${solucion}`,
        is_bot: true,
        metadata: { ticketId: actualizado.id, tipo: "resuelto" },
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

/** POST /incidents/:id/tomar  (desarrollador): el ticket "Sin asignar" queda a su nombre */
export async function tomarTicket(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const user = req.user!;

    if (user.rol !== "desarrollador") {
      res.status(403).json({ error: "Solo un desarrollador puede tomar tickets del área" });
      return;
    }

    const ticket = await buscarTicket(id);
    if (!ticket) {
      res.status(404).json({ error: "Incidente no encontrado" });
      return;
    }
    if (!ticket.en_area_desarrollo || ticket.estado === "resuelto") {
      res.status(400).json({ error: "Este ticket no está pendiente en el Área de Desarrollo" });
      return;
    }

    const nombre = await nombreDe(user.userId, user.documento);

    const tomado = await db.transaction(async (tx) => {
      // "atendido_por_id IS NULL" dentro del mismo UPDATE: si dos lo toman a la vez, solo uno gana
      const [fila] = await tx
        .update(incidents)
        .set({
          atendido_por_id: user.userId,
          // Al tener responsable pasa a En proceso. Pendiente se queda.
          estado: ticket.estado === "abierto" ? "en_proceso" : ticket.estado,
          updated_at: new Date(),
        })
        .where(
          and(
            eq(incidents.id, id),
            eq(incidents.en_area_desarrollo, true),
            isNull(incidents.atendido_por_id),
            ne(incidents.estado, "resuelto")
          )
        )
        .returning();
      if (!fila) return null;

      await tx.insert(incidentComments).values({
        incident_id: id,
        autor: nombre,
        autor_id: user.userId,
        texto: "Tomó el ticket",
        tipo: "nota_interna",
        interno: true,
      });
      return fila;
    });

    if (!tomado) {
      res.status(409).json({ error: "Otro desarrollador ya tomó este ticket" });
      return;
    }
    res.json(tomado);
  } catch (error) {
    logger.error("Tomar ticket error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al tomar el ticket" });
  }
}

/** POST /incidents/:id/soltar  (el desarrollador que lo tiene, o el admin): vuelve a "Sin asignar" */
export async function soltarTicket(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const user = req.user!;

    if (user.rol !== "desarrollador" && user.rol !== "admin") {
      res.status(403).json({ error: "Solo el Área de Desarrollo o el administrador puede soltar tickets" });
      return;
    }

    const ticket = await buscarTicket(id);
    if (!ticket) {
      res.status(404).json({ error: "Incidente no encontrado" });
      return;
    }
    if (!ticket.en_area_desarrollo || ticket.estado === "resuelto" || !ticket.atendido_por_id) {
      res.status(400).json({ error: "Este ticket no lo tiene ningún desarrollador" });
      return;
    }
    if (user.rol === "desarrollador" && !hasFullAccess(user) && ticket.atendido_por_id !== user.userId) {
      res.status(403).json({ error: "Solo puedes soltar un ticket que tomaste tú" });
      return;
    }

    const nombre = await nombreDe(user.userId, user.documento);
    const deQuien = await nombreDe(ticket.atendido_por_id, "el desarrollador");

    const suelto = await db.transaction(async (tx) => {
      const [fila] = await tx
        .update(incidents)
        // Sin responsable vuelve a Abierto (misma regla que al quitar el técnico)
        .set({ atendido_por_id: null, estado: "abierto", updated_at: new Date() })
        .where(and(eq(incidents.id, id), eq(incidents.atendido_por_id, ticket.atendido_por_id!)))
        .returning();
      if (!fila) return null;

      await tx.insert(incidentComments).values({
        incident_id: id,
        autor: nombre,
        autor_id: user.userId,
        texto: user.userId === ticket.atendido_por_id ? "Soltó el ticket" : `Le quitó el ticket a ${deQuien}`,
        tipo: "nota_interna",
        interno: true,
      });
      return fila;
    });

    if (!suelto) {
      res.status(409).json({ error: "El ticket cambió mientras lo soltabas. Recarga e intenta de nuevo." });
      return;
    }
    res.json(suelto);
  } catch (error) {
    logger.error("Soltar ticket error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al soltar el ticket" });
  }
}
