import { Request, Response } from "express";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "../../db";
import { incidents, incidentComments, incidentAsignaciones, users } from "../../db/schema";
import { logger } from "../../lib/logger";
import { hasFullAccess, isAdminRole } from "../../middlewares/admin";
import { avisarMensajeDelEquipo } from "./avisos";

// Chat de seguimiento de un ticket (fase 2B).
// Los mensajes se guardan en incident_comments; los seguimientos viejos ya son mensajes.

const ROLES_EQUIPO = ["admin", "tecnico", "desarrollador"];

/** Admin, técnicos y desarrolladores: ven los mensajes internos */
/**
 * Cómo se firma el cierre de un ticket. Si lo resolvió un desarrollador:
 * el equipo ve "Área de Desarrollo: [nombre]" y el punto solo "Área de Desarrollo".
 * Si lo resolvió otra persona: su nombre. Devuelve null si no hay quién.
 */
export async function firmaDeCierre(cerradoPorId: string | null, paraEquipo: boolean): Promise<string | null> {
  if (!cerradoPorId) return null;
  const [quien] = await db
    .select({ nombre: users.nombre, rol: users.rol })
    .from(users)
    .where(eq(users.id, cerradoPorId))
    .limit(1);
  if (!quien) return null;
  if (quien.rol === "desarrollador") return paraEquipo ? `Área de Desarrollo: ${quien.nombre}` : "Área de Desarrollo";
  return quien.nombre;
}

export function esEquipo(rol: string | null | undefined): boolean {
  return !!rol && ROLES_EQUIPO.includes(rol);
}

type TicketChat = {
  user_id: string;
  tecnico_id: string | null;
  estado: string;
  en_area_desarrollo: boolean;
  atendido_por_id?: string | null;
};
type UsuarioChat = { userId: string; rol: string; documento?: string };

/** Tipo del historial cuando un ticket se envía al Área de Desarrollo */
export const TIPO_ENVIO_DESARROLLO = "envio_desarrollo";

/** ¿El ticket fue enviado alguna vez al Área de Desarrollo? (aunque ya lo hayan devuelto o resuelto) */
export async function pasoPorDesarrollo(incidentId: string): Promise<boolean> {
  const [fila] = await db
    .select({ id: incidentAsignaciones.id })
    .from(incidentAsignaciones)
    .where(
      and(
        eq(incidentAsignaciones.incident_id, incidentId),
        eq(incidentAsignaciones.tipo, TIPO_ENVIO_DESARROLLO)
      )
    )
    .limit(1);
  return !!fila;
}

/** ¿Puede ver el chat de este ticket? */
export function puedeVer(ticket: TicketChat, user: UsuarioChat, pasoPorElArea = false): boolean {
  if (isAdminRole(user.rol) || hasFullAccess(user)) return true;
  // El Área de Desarrollo ve los tickets que tiene ahora y los que pasaron por ella
  if (user.rol === "desarrollador") return ticket.en_area_desarrollo || pasoPorElArea;
  return ticket.user_id === user.userId;
}

/** ¿Puede escribir? Devuelve null si puede, o el motivo si no puede. */
export function motivoNoPuedeEscribir(ticket: TicketChat, user: UsuarioChat): string | null {
  if (ticket.estado === "resuelto") return "El ticket está resuelto: el chat está cerrado";
  if (hasFullAccess(user)) return null;
  if (user.rol === "desarrollador") {
    // Solo el desarrollador que tomó el ticket escribe, y mientras esté en el área
    if (!ticket.en_area_desarrollo) return "Este ticket ya no está en el Área de Desarrollo";
    if (!ticket.atendido_por_id) return "Toma el ticket para poder escribir";
    return ticket.atendido_por_id === user.userId ? null : "Este ticket lo tiene otro desarrollador";
  }
  if (user.rol === "tecnico") {
    if (ticket.tecnico_id === user.userId) return null;
    return ticket.en_area_desarrollo
      ? "El ticket está en el Área de Desarrollo"
      : "Solo la persona asignada puede escribir en este ticket";
  }
  return ticket.user_id === user.userId ? null : "No puedes escribir en este ticket";
}

/** Máximo de mensajes que el punto envía cada vez que el equipo le pide respuesta */
export const MAX_MENSAJES_PUNTO = 3;

type MensajePublico = { lado: string; requiere_respuesta: boolean };

/**
 * Turno del punto: escribe cuando el equipo le pidió respuesta, máximo 3 mensajes por pedido.
 * - Cuenta desde el ÚLTIMO mensaje del equipo que pidió respuesta.
 * - Si después el equipo escribe algo normal (sin pedir respuesta) y el punto AÚN NO había
 *   contestado, el pedido sigue abierto: antes se cerraba y el punto no podía enviar lo que escribía.
 * - Si el punto ya contestó y el equipo le responde con un mensaje normal, el turno se cierra
 *   (el equipo ya leyó la respuesta).
 * Recibe los mensajes que ve el punto (sin internos), en orden.
 */
export function turnoDelPunto(mensajes: MensajePublico[]): { motivo: string | null; restantes: number } {
  let ultimoPedido = -1;
  for (let i = mensajes.length - 1; i >= 0; i--) {
    if (mensajes[i].lado === "equipo" && mensajes[i].requiere_respuesta) {
      ultimoPedido = i;
      break;
    }
  }
  if (ultimoPedido === -1) {
    return { motivo: "Podrás escribir cuando el técnico te pida un dato.", restantes: 0 };
  }

  const despues = mensajes.slice(ultimoPedido + 1);
  const primeraRespuesta = despues.findIndex((m) => m.lado === "punto");
  // El punto ya contestó y luego el equipo escribió algo normal: el equipo ya atendió la respuesta
  if (primeraRespuesta !== -1 && despues.slice(primeraRespuesta).some((m) => m.lado === "equipo")) {
    return { motivo: "Podrás escribir cuando el técnico te pida un dato.", restantes: 0 };
  }

  const enviados = despues.filter((m) => m.lado === "punto").length;
  const restantes = Math.max(0, MAX_MENSAJES_PUNTO - enviados);
  if (restantes === 0) {
    return {
      motivo: `Ya enviaste ${MAX_MENSAJES_PUNTO} mensajes. Espera a que el técnico te responda.`,
      restantes: 0,
    };
  }
  return { motivo: null, restantes };
}

/** ¿El mensaje lo escribió el punto? (los seguimientos viejos sin autor_id se reconocen por el nombre) */
function esDelPunto(
  m: { autor_id: string | null; autor: string },
  ticket: { user_id: string; nombre: string }
): boolean {
  return m.autor_id === ticket.user_id || (m.autor_id === null && m.autor === ticket.nombre);
}

async function buscarTicket(id: string) {
  const [ticket] = await db
    .select()
    .from(incidents)
    .where(and(eq(incidents.id, id), isNull(incidents.deleted_at)))
    .limit(1);
  return ticket;
}

/** GET /incidents/:id/mensajes */
export async function listarMensajes(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const user = req.user!;

    const ticket = await buscarTicket(id);
    if (!ticket) {
      res.status(404).json({ error: "Incidente no encontrado" });
      return;
    }
    const pasoPorElArea = user.rol === "desarrollador" && (await pasoPorDesarrollo(id));
    if (!puedeVer(ticket, user, pasoPorElArea)) {
      res.status(403).json({ error: "Acceso denegado" });
      return;
    }

    const equipo = esEquipo(user.rol);

    const filas = await db
      .select({
        id: incidentComments.id,
        autor: incidentComments.autor,
        autor_id: incidentComments.autor_id,
        autor_rol: users.rol,
        tipo: incidentComments.tipo,
        interno: incidentComments.interno,
        requiere_respuesta: incidentComments.requiere_respuesta,
        texto: incidentComments.texto,
        imagenes: incidentComments.imagenes,
        fecha: incidentComments.fecha,
        edited_at: incidentComments.edited_at,
      })
      .from(incidentComments)
      .leftJoin(users, eq(users.id, incidentComments.autor_id))
      .where(
        and(
          eq(incidentComments.incident_id, id),
          // El punto nunca recibe los mensajes internos
          equipo ? undefined : eq(incidentComments.interno, false)
        )
      )
      .orderBy(asc(incidentComments.fecha));

    const mensajes = [
      // 1. La solicitud del punto siempre es el primer mensaje
      {
        id: `solicitud-${ticket.id}`,
        tipo: "solicitud",
        autor: ticket.reportante_nombre || ticket.nombre,
        lado: "punto",
        es_mio: ticket.user_id === user.userId,
        interno: false,
        requiere_respuesta: false,
        texto: ticket.descripcion,
        imagenes: ticket.imagenes ?? [],
        fecha: ticket.created_at,
        editado: false,
      },
      // 2. Los mensajes del chat (incluidos los seguimientos viejos)
      ...filas.map((m) => {
        const delPunto = esDelPunto(m, ticket);
        // Al punto, los desarrolladores le aparecen como "Área de Desarrollo"
        const autor =
          !equipo && m.autor_rol === "desarrollador" ? "Área de Desarrollo" : m.autor;
        return {
          id: m.id,
          tipo: m.tipo,
          autor,
          lado: delPunto ? "punto" : "equipo",
          es_mio: m.autor_id === user.userId,
          interno: m.interno,
          requiere_respuesta: m.requiere_respuesta,
          texto: m.texto,
          imagenes: m.imagenes ?? [],
          fecha: m.fecha,
          editado: m.edited_at !== null,
        };
      }),
    ];

    // 3. Tickets viejos: su solución se muestra al final, marcada "Solución"
    if (ticket.estado === "resuelto" && ticket.solucion && !filas.some((f) => f.tipo === "solucion")) {
      // Si la resolvió el Área de Desarrollo, se firma con el área (y el nombre solo para el equipo)
      const firma = await firmaDeCierre(ticket.cerrado_por, equipo);
      mensajes.push({
        id: `solucion-${ticket.id}`,
        tipo: "solucion",
        autor: (firma?.startsWith("Área de Desarrollo") ? firma : null) || ticket.agente || "Soporte",
        lado: "equipo",
        es_mio: false,
        interno: false,
        requiere_respuesta: false,
        texto: ticket.solucion,
        // Las fotos que se adjuntaron al resolver
        imagenes: ticket.solucion_imagenes ?? [],
        fecha: ticket.fecha_cierre ?? ticket.updated_at,
        editado: false,
      });
    }

    let motivo = motivoNoPuedeEscribir(ticket, user);
    let mensajesRestantes: number | null = null;
    // El punto solo escribe cuando le piden respuesta, y máximo 3 mensajes
    if (!motivo && !equipo) {
      const turno = turnoDelPunto(mensajes);
      motivo = turno.motivo;
      mensajesRestantes = turno.restantes;
    }
    res.json({ mensajes, puede_escribir: motivo === null, motivo, mensajes_restantes: mensajesRestantes });
  } catch (error) {
    logger.error("List mensajes error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al cargar los mensajes" });
  }
}

/** POST /incidents/:id/mensajes  body: { texto, imagenes?, interno?, requiere_respuesta? } */
export async function enviarMensaje(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const user = req.user!;
    const { texto, imagenes, interno, requiere_respuesta } = req.body as {
      texto: string;
      imagenes?: string[];
      interno?: boolean;
      requiere_respuesta?: boolean;
    };

    if (!texto && !(imagenes && imagenes.length > 0)) {
      res.status(400).json({ error: "Escribe un mensaje o adjunta una foto" });
      return;
    }

    const ticket = await buscarTicket(id);
    if (!ticket) {
      res.status(404).json({ error: "Incidente no encontrado" });
      return;
    }
    const motivo = motivoNoPuedeEscribir(ticket, user);
    if (motivo) {
      res.status(403).json({ error: motivo });
      return;
    }

    const equipo = esEquipo(user.rol);

    // El punto solo escribe cuando le piden respuesta, y máximo 3 mensajes
    if (!equipo) {
      const publicos = await db
        .select({
          autor_id: incidentComments.autor_id,
          autor: incidentComments.autor,
          requiere_respuesta: incidentComments.requiere_respuesta,
        })
        .from(incidentComments)
        .where(and(eq(incidentComments.incident_id, id), eq(incidentComments.interno, false)))
        .orderBy(asc(incidentComments.fecha));
      const turno = turnoDelPunto(
        publicos.map((m) => ({
          lado: esDelPunto(m, ticket) ? "punto" : "equipo",
          requiere_respuesta: m.requiere_respuesta,
        }))
      );
      if (turno.motivo) {
        res.status(403).json({ error: turno.motivo });
        return;
      }
    }
    // El punto nunca escribe mensajes internos
    const esInterno = equipo && interno === true;

    const [autorFila] = await db
      .select({ nombre: users.nombre })
      .from(users)
      .where(eq(users.id, user.userId))
      .limit(1);

    const [mensaje] = await db
      .insert(incidentComments)
      .values({
        incident_id: id,
        autor: autorFila?.nombre || user.documento,
        autor_id: user.userId,
        texto,
        imagenes: imagenes && imagenes.length > 0 ? imagenes : null,
        tipo: esInterno ? "nota_interna" : "mensaje",
        interno: esInterno,
        // Solo el equipo pide respuesta, y nunca en una nota interna
        requiere_respuesta: equipo && !esInterno && requiere_respuesta === true,
      })
      .returning();

    const cambios: Partial<typeof incidents.$inferInsert> = { updated_at: new Date() };
    // El primer mensaje del equipo en un ticket Abierto lo pasa a En proceso (Pendiente lo cambia una persona)
    if (equipo && !esInterno && ticket.estado === "abierto") cambios.estado = "en_proceso";
    await db.update(incidents).set(cambios).where(eq(incidents.id, id));

    // Aviso al punto en Inicio cuando el equipo le escribe (con notificación si le piden respuesta)
    if (equipo && !esInterno) {
      await avisarMensajeDelEquipo(ticket.user_id, id, texto, mensaje.requiere_respuesta);
    }

    res.status(201).json(mensaje);
  } catch (error) {
    logger.error("Enviar mensaje error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al enviar el mensaje" });
  }
}