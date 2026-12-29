import { Request, Response } from "express";
import { eq, ilike, or, and, desc, gte, lte, isNotNull, ne, inArray, isNull, sql, getTableColumns, type SQL } from "drizzle-orm";
import { db } from "../../db";
import { incidents, incidentComments, users, messages, pushTokens, incidentAsignaciones } from "../../db/schema";
import { logger } from "../../lib/logger";
import { env } from "../../config/env";
import { escapeLike } from "../../lib/like";
import { colombiaDayStart, colombiaDayEnd } from "../../lib/dates";
import { isAdminRole, hasFullAccess } from "../../middlewares/admin";
import { GRUPOS_CATEGORIA } from "./incidents.schema";
import { pasoPorDesarrollo, TIPO_ENVIO_DESARROLLO, firmaDeCierre } from "./mensajes.controller";
import { cerrarVisitasDelTicket } from "../seguimiento/cerrar-visitas";

type ExpoPushMessage = { to: string } & Record<string, unknown>;

/**
 * Envía push vía Expo en lotes de <=100 (límite de la API) y hace best-effort
 * de limpieza: tokens que Expo reporta como DeviceNotRegistered se eliminan
 * para no acumular tokens muertos ni desperdiciar cuota.
 */
export async function sendExpoPush(messages: ExpoPushMessage[]): Promise<void> {
  const CHUNK_SIZE = 100;
  for (let offset = 0; offset < messages.length; offset += CHUNK_SIZE) {
    const chunk = messages.slice(offset, offset + CHUNK_SIZE);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
      };
      if (env.EXPO_ACCESS_TOKEN) {
        headers["Expo-Access-Token"] = env.EXPO_ACCESS_TOKEN;
      }
      const response = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers,
        body: JSON.stringify(chunk),
        signal: controller.signal,
      });
      if (!response.ok) {
        logger.warn("Push notification response", { status: response.status });
        continue;
      }
      const body = (await response.json().catch(() => null)) as {
        data?: Array<{ status?: string; message?: { details?: Array<{ errorCode?: string }> } }>;
      } | null;
      const tickets = body?.data;
      if (!Array.isArray(tickets)) continue;
      for (let i = 0; i < tickets.length; i++) {
        const ticket = tickets[i];
        const errorCodes = (ticket.message?.details ?? [])
          .map((d) => d.errorCode)
          .join(",");
        if (errorCodes.includes("DeviceNotRegistered")) {
          await db
            .delete(pushTokens)
            .where(eq(pushTokens.token, chunk[i].to))
            .catch(() => {});
        }
      }
    } catch (err) {
      logger.warn("Push notification send error", { error: (err as Error).message });
    } finally {
      clearTimeout(timeout);
    }
  }
}

export async function createIncident(
  req: Request,
  res: Response
): Promise<void> {
  try {
    // Un admin puede abrir un ticket A NOMBRE DE un usuario (documento en el
    // body); para usuarios normales el documento se ignora y el ticket es suyo.
    // El técnico (app de técnicos) también lo abre a nombre de un punto de venta, escribiendo
    // el código de la sucursal como en el panel, y el ticket queda asignado a él.
    const esTecnicoCreando = req.user!.rol === "tecnico";
    const puedeANombreDeOtro = isAdminRole(req.user!.rol) || hasFullAccess(req.user) || esTecnicoCreando;
    const targetDocumento =
      puedeANombreDeOtro &&
      typeof req.body.documento === "string" &&
      req.body.documento.trim().length > 0
        ? req.body.documento.trim()
        : undefined;

    if (esTecnicoCreando && !targetDocumento) {
      res.status(400).json({ error: "Escribe el código de la sucursal del punto de venta." });
      return;
    }

    let owner: { id: string; nombre: string; documento: string } | undefined;

    if (targetDocumento) {
      const [targetUser] = await db
        .select({ id: users.id, nombre: users.nombre, documento: users.documento, rol: users.rol })
        .from(users)
        .where(and(eq(users.documento, targetDocumento), isNull(users.deleted_at)))
        .limit(1);

      if (!targetUser) {
        res.status(404).json({ error: "No existe un usuario con ese documento" });
        return;
      }
      // El técnico solo abre tickets a nombre de puntos de venta (no de otro técnico ni de un admin)
      if (esTecnicoCreando && targetUser.rol !== "user" && targetUser.rol !== "asesor") {
        res.status(404).json({ error: "No existe un punto de venta con ese código" });
        return;
      }
      owner = targetUser;
    } else {
      const [self] = await db
        .select({ id: users.id, nombre: users.nombre, documento: users.documento })
        .from(users)
        .where(and(eq(users.id, req.user!.userId), isNull(users.deleted_at)))
        .limit(1);

      if (!self) {
        res.status(401).json({ error: "Usuario no encontrado" });
        return;
      }
      owner = self;
    }

    // Si lo crea un técnico, queda asignado a él y En proceso (listo para "Iniciar ruta")
    let tecnico: { id: string; nombre: string } | undefined;
    if (esTecnicoCreando) {
      const [yo] = await db
        .select({ id: users.id, nombre: users.nombre })
        .from(users)
        .where(and(eq(users.id, req.user!.userId), isNull(users.deleted_at)))
        .limit(1);
      if (!yo) {
        res.status(401).json({ error: "Usuario no encontrado" });
        return;
      }
      tecnico = yo;
    }

    const [incident] = await db
      .insert(incidents)
      .values({
        user_id: owner.id,
        nombre: owner.nombre,
        documento: owner.documento,
        punto_venta: targetDocumento ? req.body.punto_venta : owner.nombre,
        telefono: req.body.telefono || "",
        descripcion: req.body.descripcion,
        urgencia: req.body.urgencia || "media",
        categoria: req.body.categoria ?? null,
                reportante_nombre: req.body.reportante_nombre ?? null,
        reportante_cedula: req.body.reportante_cedula ?? null,
        imagenes: req.body.imagenes ?? null,
        estado: tecnico ? "en_proceso" : "abierto",
        ...(tecnico ? { tecnico_id: tecnico.id, agente: tecnico.nombre } : {}),
        visto_por_admin: false,
      })
      .returning();

    res.status(201).json(incident);
  } catch (error) {
    logger.error("Create incident error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al crear el incidente" });
  }
}

/**
 * Filtros de la tabla de tickets. Los usan la lista (listIncidents) y la
 * exportación a Excel (exportIncidents), para que el Excel traiga siempre
 * lo mismo que se ve en pantalla.
 */
export function condicionesDeFiltro(
  q: Record<string, unknown>,
  user: { rol: string; userId: string; documento?: string }
): SQL[] {
  const search = q.search as string | undefined;
  const estado = q.estado as string | undefined;
  const urgencia = q.urgencia as string | undefined;
  const categoria = q.categoria as string | undefined;
  const grupo = q.grupo as keyof typeof GRUPOS_CATEGORIA | undefined;
  const asignado = q.asignado as string | undefined;
  const desarrollador = q.desarrollador as string | undefined;

  const conditions: SQL[] = [isNull(incidents.deleted_at)];

  if (user.rol === "desarrollador" && !hasFullAccess(user)) {
    // Con assignedOnly (el número del menú): los que están ahora en el área.
    // Sin él: todos los que pasaron por el área (actuales, resueltos y devueltos).
    conditions.push(
      q.assignedOnly
        ? eq(incidents.en_area_desarrollo, true)
        : sql`exists (select 1 from ${incidentAsignaciones} where ${incidentAsignaciones.incident_id} = ${incidents.id} and ${incidentAsignaciones.tipo} = ${TIPO_ENVIO_DESARROLLO})`
    );
  } else if (user.rol === "desarrollador" && hasFullAccess(user)) {
    if (q.assignedOnly) {
      conditions.push(eq(incidents.en_area_desarrollo, true));
    } else if (q.soloDesarrollo) {
      conditions.push(
        sql`exists (select 1 from ${incidentAsignaciones} where ${incidentAsignaciones.incident_id} = ${incidents.id} and ${incidentAsignaciones.tipo} = ${TIPO_ENVIO_DESARROLLO})`
      );
    }
  } else if (user.rol === "tecnico" && q.assignedOnly) {
    conditions.push(eq(incidents.tecnico_id, user.userId));
  } else if (!isAdminRole(user.rol) && !hasFullAccess(user)) {
    conditions.push(eq(incidents.user_id, user.userId));
  }

  if (q.start && q.end) {
    conditions.push(gte(incidents.created_at, colombiaDayStart(q.start as string)));
    conditions.push(lte(incidents.created_at, colombiaDayEnd(q.end as string)));
  }

  if (search) {
    const hexChars = search.replace(/[^A-Fa-f0-9]/g, "").toLowerCase();
    const term = escapeLike(search);
    conditions.push(
      or(
        hexChars.length >= 4 ? sql`replace(${incidents.id}::text, '-', '') ILIKE ${`%${escapeLike(hexChars)}`}` : sql`1=0`,
        ilike(incidents.nombre, `%${term}%`),
        ilike(incidents.punto_venta, `%${term}%`),
        ilike(incidents.descripcion, `%${term}%`)
      ) ?? sql`1=0`
    );
  }

  if (estado) {
    conditions.push(eq(incidents.estado, estado as "abierto" | "pendiente" | "en_proceso" | "resuelto"));
  }

  if (urgencia) {
    conditions.push(eq(incidents.urgencia, urgencia as "baja" | "media" | "alta"));
  }

  if (categoria) {
    // Un problema exacto
    conditions.push(eq(incidents.categoria, categoria));
  } else if (grupo) {
    // Todos los problemas de un grupo (equipos o instalaciones / programas o internet)
    conditions.push(inArray(incidents.categoria, [...GRUPOS_CATEGORIA[grupo]]));
  }

  // Filtro "Asignado a": tickets sin técnico, o los de un técnico en particular
  if (asignado === "sin_asignar") {
    // Sin técnico y que no esté en el Área de Desarrollo
    conditions.push(isNull(incidents.tecnico_id));
    conditions.push(eq(incidents.en_area_desarrollo, false));
  } else if (asignado === "area_desarrollo") {
    conditions.push(eq(incidents.en_area_desarrollo, true));
  } else if (asignado === "devueltos") {
    conditions.push(eq(incidents.devuelto_desarrollo, true));
  } else if (asignado) {
    conditions.push(eq(incidents.tecnico_id, asignado));
  }

  // Filtro "Desarrollador": los tickets que tomó (en curso o ya resueltos por él)
  if (desarrollador) {
    conditions.push(eq(incidents.atendido_por_id, desarrollador));
  }

  // Ruta: tickets que el administrador mandó a resolver en persona (no cuenta si se canceló)
  if (q.ruta) {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM desplazamientos d WHERE d.incident_id = "incidents"."id" AND d.estado <> 'cancelado')`
    );
  }

  // Área de Desarrollo: los que ningún desarrollador ha tomado todavía
  if (q.sueltos) {
    conditions.push(eq(incidents.en_area_desarrollo, true));
    conditions.push(isNull(incidents.atendido_por_id));
  }

  return conditions;
}

export async function listIncidents(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const q = req.validatedQuery!;
    const page = q.page as number;
    const limit = q.limit as number;
    const offset = (page - 1) * limit;
    const conditions = condicionesDeFiltro(q, req.user!);

    const whereClause =
      conditions.length > 0 ? and(...conditions) : undefined;

    const totalResult = await db.$count(
      incidents,
      whereClause
    );

   const items = await db
      .select({
        ...getTableColumns(incidents),
        comments_count: sql<number>`(SELECT COUNT(*)::int FROM ${incidentComments} WHERE ${incidentComments.incident_id} = ${incidents.id})`,
                // Área de Desarrollo: nombre del desarrollador que tomó el ticket
        atendido_por_nombre: sql<string | null>`(SELECT ${users.nombre} FROM ${users} WHERE ${users.id} = ${incidents.atendido_por_id})`,
        // Técnico que lo mandó a Desarrollo: sale preseleccionado al devolverlo
        // (con alias "ia" y "incidents"."id" escritos completos: Drizzle no pone el nombre de la tabla
        // y dentro de la subconsulta "id" sería el de incident_asignaciones)
        tecnico_envio_id: sql<string | null>`(SELECT COALESCE(ia.de_usuario_id, ia.asignado_por_id) FROM incident_asignaciones ia WHERE ia.incident_id = "incidents"."id" AND ia.tipo = 'envio_desarrollo' ORDER BY ia.created_at DESC LIMIT 1)`,
        // Ruta: estado de la última visita (enviado, en_ruta, en_sitio, terminado, cancelado) o null
        ruta_estado: sql<string | null>`(SELECT d.estado FROM desplazamientos d WHERE d.incident_id = "incidents"."id" ORDER BY d.enviado_at DESC LIMIT 1)`,
      })
      .from(incidents)
      .where(whereClause)
      .orderBy(desc(incidents.created_at))
      .limit(limit)
      .offset(offset);

    res.json({
      items,
      total: totalResult,
      page,
      limit,
      totalPages: Math.ceil(totalResult / limit),
    });
  } catch (error) {
    logger.error("List incidents error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al listar incidentes" });
  }
}

export async function getIncident(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const { id } = req.params as { id: string };

    const [incident] = await db
      .select()
      .from(incidents)
      .where(and(eq(incidents.id, id), isNull(incidents.deleted_at)))
      .limit(1);

    if (!incident) {
      res.status(404).json({ error: "Incidente no encontrado" });
      return;
    }

    const esDelArea =
      req.user!.rol === "desarrollador" &&
      (incident.en_area_desarrollo || (await pasoPorDesarrollo(id)));
    const canAccessIncident =
      hasFullAccess(req.user) ||
      req.user!.rol === "tecnico" ||
      esDelArea ||
      incident.user_id === req.user!.userId;
    if (!canAccessIncident) {
      res.status(403).json({ error: "Acceso denegado" });
      return;
    }

    // "Resuelto por": si fue un desarrollador, "Área de Desarrollo: [nombre]" (al punto, sin el nombre)
    const paraEquipo = isAdminRole(req.user!.rol) || req.user!.rol === "desarrollador";
    const cerrado_por_nombre = await firmaDeCierre(incident.cerrado_por, paraEquipo);

    // Desarrollador que tomó el ticket (solo para el equipo)
    let atendido_por_nombre: string | null = null;
    if (paraEquipo && incident.atendido_por_id) {
      const [dev] = await db.select({ nombre: users.nombre }).from(users).where(eq(users.id, incident.atendido_por_id)).limit(1);
      atendido_por_nombre = dev?.nombre || null;
    }

    const comments = await db
      .select()
      .from(incidentComments)
      .where(
        and(
          eq(incidentComments.incident_id, id),
          // El punto no recibe los mensajes internos del chat
          isAdminRole(req.user!.rol) || req.user!.rol === "desarrollador"
            ? undefined
            : eq(incidentComments.interno, false)
        )
      )
      .orderBy(desc(incidentComments.fecha));

    res.json({ ...incident, cerrado_por_nombre, atendido_por_nombre, comments });
  } catch (error) {
    logger.error("Get incident error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al obtener el incidente" });
  }
}

// Abierto: llegó y nadie lo tiene. En proceso: alguien lo atiende.
// Pendiente: en espera (lo pone una persona a mano). Resuelto: cerrado.
const VALID_TRANSITIONS: Record<string, string[]> = {
  abierto: ["en_proceso", "pendiente", "resuelto"],
  pendiente: ["en_proceso", "resuelto"],
  en_proceso: ["pendiente", "resuelto"],
  resuelto: [], // un resuelto no se reabre aquí: se usa POST /incidents/:id/reabrir
};
export async function updateIncident(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const { estado, agente, tecnico_id, solucion, solucion_imagenes, imagen_url, comentario } = req.body;

    if ((tecnico_id !== undefined || agente !== undefined) && !isAdminRole(req.user!.rol) && !hasFullAccess(req.user)) {
      res.status(403).json({ error: "Solo un administrador o técnico puede asignar técnicos" });
      return;
    }


    // Solo el técnico asignado puede cambiar el estado o hacer seguimientos.
    // El admin puede en cualquier ticket. Asignar lo pueden hacer admin y técnicos.
    const cambiaContenido =
      estado !== undefined || solucion !== undefined || imagen_url !== undefined || comentario !== undefined;
    if (req.user!.rol === "tecnico" && cambiaContenido && tecnico_id !== req.user!.userId) {
      const [actual] = await db
        .select({ tecnico_id: incidents.tecnico_id })
        .from(incidents)
        .where(and(eq(incidents.id, id), isNull(incidents.deleted_at)))
        .limit(1);
      if (!actual) {
        res.status(404).json({ error: "Incidente no encontrado" });
        return;
      }
      if (actual.tecnico_id !== req.user!.userId) {
        res.status(403).json({ error: "Solo el técnico asignado puede cambiar el estado o hacer seguimientos de este ticket" });
        return;
      }
    }

    let technician: { id: string; nombre: string } | undefined;
    if (tecnico_id !== undefined && tecnico_id !== null) {
      const [activeTechnician] = await db
        .select({ id: users.id, nombre: users.nombre })
        .from(users)
        .where(
          and(
            eq(users.id, tecnico_id),
            eq(users.rol, "tecnico"),
            eq(users.estado, "activo"),
            isNull(users.deleted_at)
          )
        )
        .limit(1);

      if (!activeTechnician) {
        res.status(404).json({ error: "Técnico no encontrado o inactivo" });
        return;
      }
      technician = activeTechnician;
    }

        // Historial: quién tenía el ticket antes de este cambio
    let previousTecnicoId: string | null = null;
    let estadoAntesDeAsignar: "abierto" | "pendiente" | "en_proceso" | "resuelto" | undefined;
    if (tecnico_id !== undefined) {
      const [actual] = await db
        .select({ tecnico_id: incidents.tecnico_id, estado: incidents.estado })
        .from(incidents)
        .where(and(eq(incidents.id, id), isNull(incidents.deleted_at)))
        .limit(1);
      previousTecnicoId = actual?.tecnico_id ?? null;
      estadoAntesDeAsignar = actual?.estado;

      // Un ticket resuelto está cerrado: no se le asigna ni se le quita el técnico (primero hay que reabrirlo)
      if (estadoAntesDeAsignar === "resuelto") {
        res.status(400).json({ error: "El ticket está resuelto. Para asignarlo de nuevo, primero reábrelo." });
        return;
      }
    }

    let previousEstado: "abierto" | "pendiente" | "en_proceso" | "resuelto" | undefined;

    if (estado) {
      const [current] = await db
        .select({ estado: incidents.estado })
        .from(incidents)
        .where(and(eq(incidents.id, id), isNull(incidents.deleted_at)))
        .limit(1);

      previousEstado = current?.estado;

      if (current && estado !== current.estado) {
        const allowed = VALID_TRANSITIONS[current.estado];
        if (!allowed || !allowed.includes(estado)) {
          res.status(400).json({
            error: `Transición inválida: de "${current.estado}" a "${estado}"`,
          });
          return;
        }
      }
    }

    const updateData: Record<string, unknown> = { updated_at: new Date() };
    if (estado) updateData.estado = estado;
    if (tecnico_id !== undefined) {
      updateData.tecnico_id = tecnico_id;
      updateData.agente = technician?.nombre ?? null;
            // Asignar o quitar un técnico saca el ticket del Área de Desarrollo y le quita "Devuelto"
      updateData.en_area_desarrollo = false;
      updateData.devuelto_desarrollo = false;
      updateData.atendido_por_id = null;
      // Estados al asignar (solo si no se pidió un estado a mano):
      // un ticket Abierto pasa a En proceso; sin técnico, vuelve a Abierto. Pendiente se queda.
      if (!estado && estadoAntesDeAsignar && estadoAntesDeAsignar !== "resuelto") {
        if (tecnico_id && estadoAntesDeAsignar === "abierto") updateData.estado = "en_proceso";
        if (tecnico_id === null) updateData.estado = "abierto";
      }
    } else if (agente !== undefined) {
      updateData.agente = agente;
    }
    if (solucion !== undefined) updateData.solucion = solucion;
    // Las fotos de la solución solo se guardan al resolver
    if (estado === "resuelto" && solucion_imagenes !== undefined) updateData.solucion_imagenes = solucion_imagenes;
    if (imagen_url !== undefined) updateData.imagen_url = imagen_url;

    if (estado === "resuelto") {
      updateData.cerrado_por = req.user!.userId;
      updateData.fecha_cierre = new Date();
    }else if (estado === "abierto" || estado === "pendiente" || estado === "en_proceso") {
      // Si se reabre, limpiamos los datos de cierre
      updateData.cerrado_por = null;
      updateData.fecha_cierre = null;
    }

    const updateConditions = [eq(incidents.id, id), isNull(incidents.deleted_at)];
    if (estado && previousEstado !== undefined) {
      updateConditions.push(eq(incidents.estado, previousEstado));
    }

    const [updated] = await db
      .update(incidents)
      .set(updateData)
      .where(and(...updateConditions))
      .returning();

    if (!updated) {
      if (estado && previousEstado !== undefined) {
        const [still] = await db
          .select({ estado: incidents.estado })
          .from(incidents)
          .where(and(eq(incidents.id, id), isNull(incidents.deleted_at)))
          .limit(1);
        if (still) {
          res.status(409).json({
            error: `El estado del ticket cambió concurrentemente (ahora "${still.estado}"). Refresca e intenta de nuevo.`,
          });
          return;
        }
      }
      res.status(404).json({ error: "Incidente no encontrado" });
      return;
    }

        // Historial: anotar si cambió la persona asignada
    const nuevoTecnicoId = tecnico_id ?? null;
    if (tecnico_id !== undefined && nuevoTecnicoId !== previousTecnicoId) {
      try {
        await db.insert(incidentAsignaciones).values({
          incident_id: id,
          de_usuario_id: previousTecnicoId,
          a_usuario_id: nuevoTecnicoId,
          asignado_por_id: req.user!.userId,
          tipo: nuevoTecnicoId ? "asignacion" : "desasignacion",
        });
      } catch (err) {
        logger.warn("Assignment history insert failed", { error: (err as Error).message });
      }
    }

    // --- NUEVO: Notificar al técnico cuando se le asigna ---
    if (tecnico_id && technician) {
      try {
        const techTokens = await db
          .select({ token: pushTokens.token })
          .from(pushTokens)
          .where(eq(pushTokens.user_id, technician.id));

        if (techTokens.length > 0) {
          const shortId = id.replace(/-/g, "").slice(-8).toUpperCase();
          const pushMessages = techTokens.map((t) => ({
            to: t.token,
            sound: "default" as const,
            title: "Nuevo caso asignado",
            body: `Se te asignó el ticket #TK-${shortId} en ${updated.punto_venta}.`,
            data: { incidentId: id },
          }));
          await sendExpoPush(pushMessages);
        }
      } catch (pushErr) {
        logger.error("Assignment notification error", { error: (pushErr as Error).message });
      }
    }
    // --------------------------------------------------------

    // Notificar solo en la TRANSICIÓN a resuelto
    if (estado === "resuelto" && previousEstado !== "resuelto") {
      // Si tenía una visita abierta, se cierra sola (terminada si ya estaba en el punto)
      await cerrarVisitasDelTicket(id);
      const shortId = id.replace(/-/g, "").slice(-8).toUpperCase();
      const botMessage = `Tu reporte #TK-${shortId} fue resuelto.${solucion ? `\n\n**Solución:** ${solucion}` : ""}`;

      try {
        await db.insert(messages).values({
          user_id: updated.user_id,
          content: botMessage,
          is_bot: true,
          metadata: { ticketId: updated.id, tipo: "resuelto" },
        });

        const userTokens = await db
          .select({ token: pushTokens.token })
          .from(pushTokens)
          .where(eq(pushTokens.user_id, updated.user_id));

        if (userTokens.length > 0) {
          const pushMessages = userTokens.map((t) => ({
            to: t.token,
            sound: "default" as const,
            title: "Ticket resuelto",
            body: `Tu ticket #TK-${shortId} ha sido resuelto.${solucion ? ` Solución: ${solucion}` : ""}`,
            data: { incidentId: id },
          }));

          await sendExpoPush(pushMessages);
        }
      } catch (notifyErr) {
        logger.error("Resolved notification error", { error: (notifyErr as Error).message });
      }
    }
        // Guardar el comentario de seguimiento si viene en la petición
    if (comentario && comentario.trim()) {
      try {
        const [user] = await db
          .select({ nombre: users.nombre })
          .from(users)
          .where(eq(users.id, req.user!.userId))
          .limit(1);

        await db.insert(incidentComments).values({
          incident_id: id,
          autor: user?.nombre || req.user!.documento,
          texto: comentario,
        });
      } catch (err) {
        logger.error("Error guardando comentario de seguimiento", { error: (err as Error).message });
      }
    }

    res.json(updated);
  } catch (error) {
    logger.error("Update incident error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al actualizar el incidente" });
  }
}

export async function addComment(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const { texto } = req.body;

    const [incident] = await db
      .select()
      .from(incidents)
      .where(and(eq(incidents.id, id), isNull(incidents.deleted_at)))
      .limit(1);

    if (!incident) {
      res.status(404).json({ error: "Incidente no encontrado" });
      return;
    }

    const canComment =
      hasFullAccess(req.user) ||
      (req.user!.rol === "tecnico" && incident.tecnico_id === req.user!.userId) ||
      incident.user_id === req.user!.userId;
    if (!canComment) {
      res.status(403).json({ error: "Solo el técnico asignado puede hacer seguimientos de este ticket" });
      return;
    }

    const [user] = await db
      .select({ nombre: users.nombre })
      .from(users)
      .where(eq(users.id, req.user!.userId))
      .limit(1);

    const autor = user?.nombre || req.user!.documento;

    const [comment] = await db
      .insert(incidentComments)
      .values({
        incident_id: id,
        autor,
        texto,
      })
      .returning();

    // Notify ticket owner when admin/technician responds
    if (isAdminRole(req.user!.rol) || hasFullAccess(req.user)) {
      const shortId = id.replace(/-/g, "").slice(-8).toUpperCase();
      const botMessage = `📝 Tu ticket #TK-${shortId} tiene un nuevo comentario de **${autor}**:\n\n${texto}\n\nPuedes ver el detalle en la app.`;

      try {
        await db.insert(messages).values({
          user_id: incident.user_id,
          content: botMessage,
          is_bot: true,
        });
      } catch (err) {
        logger.warn("Comment notification insert failed", { error: (err as Error).message });
      }

      try {
        const userTokens = await db
          .select({ token: pushTokens.token })
          .from(pushTokens)
          .where(eq(pushTokens.user_id, incident.user_id));

        if (userTokens.length > 0) {
          const pushMessages = userTokens.map((t) => ({
            to: t.token,
            sound: "default" as const,
            title: "Nuevo comentario en tu ticket",
            body: `${autor} respondió en tu ticket #TK-${shortId}`,
            data: { incidentId: id },
          }));

          await sendExpoPush(pushMessages);
        }
      } catch (pushErr) {
        logger.error("Push notification error (comment)", { error: (pushErr as Error).message });
      }
    }

    res.status(201).json(comment);
  } catch (error) {
    logger.error("Add comment error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al agregar comentario" });
  }
}

export async function exportIncidents(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const q = req.validatedQuery!;
    const limit = Number(q.limit ?? 1000);
    const page = Number(q.page ?? 1);
    const offset = (page - 1) * limit;
    // Los mismos filtros de la tabla: el Excel trae lo mismo que se ve en pantalla
    const conditions = condicionesDeFiltro(q, req.user!);

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Total de tickets del rango, para que el panel sepa cuántas páginas pedir
    const total = await db.$count(incidents, whereClause);

    const allIncidents = await db
      .select()
      .from(incidents)
      .where(whereClause)
      // El id desempata tickets creados al mismo tiempo, para que las páginas no se crucen
      .orderBy(desc(incidents.created_at), desc(incidents.id))
      .limit(limit)
      .offset(offset);

    const incidentIds = allIncidents.map((inc) => inc.id);

    const allComments = incidentIds.length > 0
      ? await db
          .select()
          .from(incidentComments)
          .where(inArray(incidentComments.incident_id, incidentIds))
          .orderBy(desc(incidentComments.fecha))
      : [];

    const commentsByIncident = new Map<string, typeof allComments>();
    for (const comment of allComments) {
      const list = commentsByIncident.get(comment.incident_id) || [];
      list.push(comment);
      commentsByIncident.set(comment.incident_id, list);
    }

    // Nombres y roles de quien lo resolvió y del desarrollador que lo tomó (para Analítica: área y "Resuelto por")
    const idsPersonas = [
      ...new Set(allIncidents.flatMap((inc) => [inc.cerrado_por, inc.atendido_por_id]).filter((v): v is string => !!v)),
    ];
    const personas = idsPersonas.length > 0
      ? await db.select({ id: users.id, nombre: users.nombre, rol: users.rol }).from(users).where(inArray(users.id, idsPersonas))
      : [];
    const personaPorId = new Map(personas.map((p) => [p.id, p]));

    const result = allIncidents.map((inc) => {
      const cerrador = inc.cerrado_por ? personaPorId.get(inc.cerrado_por) : undefined;
      const resueltoPorDesarrollo = inc.estado === "resuelto" && cerrador?.rol === "desarrollador";
      return {
        ...inc,
        // Área: Desarrollo si el área lo tiene ahora o lo resolvió; si no, TI (los devueltos cuentan como TI)
        area: inc.en_area_desarrollo || resueltoPorDesarrollo ? "Desarrollo" : "TI",
        resuelto_por: cerrador ? (cerrador.rol === "desarrollador" ? `Área de Desarrollo: ${cerrador.nombre}` : cerrador.nombre) : null,
        atendido_por_nombre: inc.atendido_por_id ? personaPorId.get(inc.atendido_por_id)?.nombre ?? null : null,
        comments: commentsByIncident.get(inc.id) || [],
      };
    });

    res.json({
      items: result,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    logger.error("Export incidents error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al exportar incidentes" });
  }
}

export async function getAgentes(
  _req: Request,
  res: Response
): Promise<void> {
  try {
    const agentes = await db
      .selectDistinct({ agente: incidents.agente })
      .from(incidents)
      .where(and(isNotNull(incidents.agente), ne(incidents.agente, ""), isNull(incidents.deleted_at)));

    res.json(agentes.map((a) => a.agente).filter(Boolean));
  } catch (error) {
    logger.error("Get agentes error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al listar agentes" });
  }
}

/** GET /incidents/desarrolladores — para el filtro "Desarrollador" del admin (incluye inactivos: hay historial) */
export async function getDesarrolladores(_req: Request, res: Response): Promise<void> {
  try {
    const lista = await db
      .select({ id: users.id, nombre: users.nombre })
      .from(users)
      .where(and(eq(users.rol, "desarrollador"), isNull(users.deleted_at)))
      .orderBy(users.nombre);
    res.json(lista);
  } catch (error) {
    logger.error("Get desarrolladores error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al obtener los desarrolladores" });
  }
}

export async function getTechnicians(
  _req: Request,
  res: Response
): Promise<void> {
  try {
    const technicians = await db
      .select({
        id: users.id,
        documento: users.documento,
        nombre: users.nombre,
      })
      .from(users)
      .where(
        and(
          eq(users.rol, "tecnico"),
          eq(users.estado, "activo"),
          isNull(users.deleted_at)
        )
      )
      .orderBy(users.nombre);

    res.json(technicians);
  } catch (error) {
    logger.error("Get technicians error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al listar técnicos" });
  }
}

export async function getStats(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const q = req.validatedQuery!;
    const start = q.start as string | undefined;
    const end = q.end as string | undefined;
    const agente = q.agente as string | undefined;
    const conditions = [isNull(incidents.deleted_at)];

    if (agente) {
      conditions.push(eq(incidents.agente, agente));
    }
    if (req.user!.rol === "tecnico" && req.validatedQuery?.assignedOnly) {
      conditions.push(eq(incidents.tecnico_id, req.user!.userId));
    }

    if (start) {
      conditions.push(gte(incidents.created_at, colombiaDayStart(start)));
    }
    if (end) {
      conditions.push(lte(incidents.created_at, colombiaDayEnd(end)));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Día en hora de Colombia (created_at se guarda en UTC)
    const dayExpr = sql`date_trunc('day', (${incidents.created_at} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Bogota')`;

    const timelineRows = await db
      .select({
        day: sql<string>`to_char(${dayExpr}, 'YYYY-MM-DD')`,
        total: sql<number>`count(*)::int`,
        resueltos: sql<number>`(count(*) filter (where ${incidents.estado} = 'resuelto'))::int`,
      })
      .from(incidents)
      .where(whereClause)
      .groupBy(dayExpr)
      .orderBy(dayExpr);

    const timeline = timelineRows.map(({ day, total, resueltos }) => ({
      date: day,
      fecha: new Date(day + "T00:00:00").toLocaleDateString("es-CO", {
        day: "2-digit",
        month: "short",
      }),
      incidentes: total,
      resueltos,
    }));

        const pvRows = await db
      .select({
        documento: incidents.documento,
        punto_venta: incidents.punto_venta,
        total: sql<number>`count(*)::int`,
      })
      .from(incidents)
      .where(whereClause)
      .groupBy(incidents.documento, incidents.punto_venta);

    const pvCount = new Map<string, number>();
    for (const row of pvRows) {
      const pv = row.punto_venta || "Sin especificar";
      pvCount.set(pv, (pvCount.get(pv) || 0) + row.total);
    }

    const colors = ["#25207E", "#7C3AED", "#3B82F6", "#F59E0B", "#EF4444", "#22C55E", "#EC4899", "#14B8A6"];
    const sorted = Array.from(pvCount.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    const statusRows = await db
      .select({
        estado: incidents.estado,
        total: sql<number>`count(*)::int`,
      })
      .from(incidents)
      .where(whereClause)
      .groupBy(incidents.estado);

    const total = statusRows.reduce((sum, row) => sum + row.total, 0);
    const distribution = total === 0
      ? [{ name: "Sin datos", value: 100, color: "#E5E7EB" }]
      : sorted.map(([name, count], i) => ({
          name,
          value: Math.round((count / total) * 100),
          color: colors[i % colors.length],
        }));


            // Todos los puntos del período, por código, para el buscador de la tarjeta
    // (la dona solo muestra el top 8; esta lista no tiene límite)
    const porCodigo = new Map<string, { documento: string; nombre: string; total: number }>();
    for (const row of pvRows) {
      const actual = porCodigo.get(row.documento);
      if (actual) actual.total += row.total;
      else porCodigo.set(row.documento, { documento: row.documento, nombre: row.punto_venta || "Sin especificar", total: row.total });
    }
    const puntosTotales = Array.from(porCodigo.values())
      .map((p) => ({ ...p, porcentaje: total > 0 ? Math.round((p.total / total) * 100) : 0 }))
      .sort((a, b) => b.total - a.total);

    const statusCounts = {
      abiertos: 0,
      pendientes: 0,
      enProceso: 0,
      resueltos: 0,
    };
    for (const row of statusRows) {
      if (row.estado === "abierto") statusCounts.abiertos += row.total;
      else if (row.estado === "pendiente") statusCounts.pendientes += row.total;
      else if (row.estado === "en_proceso") statusCounts.enProceso += row.total;
      else if (row.estado === "resuelto") statusCounts.resueltos += row.total;
    }
    // Quién atiende: el técnico, o en Desarrollo el NOMBRE de quien lo tomó (o lo resolvió) marcado "(Desarrollo)".
    // Igual que la columna "TI / Desarrollo" del Excel y el PDF.
    const responsable = sql<string>`CASE WHEN ${incidents.en_area_desarrollo} THEN COALESCE(
      (SELECT u.nombre FROM users u WHERE u.id = COALESCE(${incidents.atendido_por_id}, ${incidents.cerrado_por})) || ' (Desarrollo)',
      'Área de Desarrollo (sin tomar)'
    ) ELSE ${incidents.agente} END`;
    const tieneResponsable = or(eq(incidents.en_area_desarrollo, true), and(isNotNull(incidents.agente), ne(incidents.agente, "")));

        // ── NUEVO: Tickets por técnico / desarrollador (para gráfica circular) ──
    const tecnicoRows = await db
      .select({
        agente: responsable,
        total: sql<number>`count(*)::int`,
      })
      .from(incidents)
      .where(and(whereClause, tieneResponsable))
      .groupBy(responsable)
      .orderBy(sql`count(*) desc`);

    const ticketsPorTecnico = tecnicoRows.map((row) => ({
      name: row.agente || "Sin asignar",
      value: row.total,
    }));

    // ── NUEVO: Tiempo promedio de resolución por técnico ──
    const tiempoRows = await db
      .select({
        agente: responsable,
        promedioHoras: sql<string>`ROUND(AVG(EXTRACT(EPOCH FROM (${incidents.fecha_cierre} - ${incidents.created_at})) / 3600)::numeric, 1)`,
        totalResueltos: sql<number>`count(*)::int`,
      })
      .from(incidents)
      .where(and(
        whereClause,
        eq(incidents.estado, "resuelto"),
        isNotNull(incidents.fecha_cierre),
        tieneResponsable,
      ))
      .groupBy(responsable)
      .orderBy(sql`count(*) desc`);

    const tiempoPorTecnico = tiempoRows.map((row) => ({
      agente: row.agente || "Sin asignar",
      promedioHoras: Number(row.promedioHoras),
      totalResueltos: row.totalResueltos,
    }));

        // ── Horas pico por franjas de atención (hora de Colombia) ──
    // Mañana 6:00 a. m. a 12:00 p. m., tarde 12:00 p. m. a 6:00 p. m.,
    // noche 6:00 p. m. a 8:30 p. m. Lo demás cuenta como "Fuera de horario".
    const horaLocal = sql`((${incidents.created_at} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Bogota')::time`;
    const franjaRows = await db
      .select({
        franja: sql<string>`CASE
          WHEN ${horaLocal} >= '06:00' AND ${horaLocal} < '12:00' THEN 'manana'
          WHEN ${horaLocal} >= '12:00' AND ${horaLocal} < '18:00' THEN 'tarde'
          WHEN ${horaLocal} >= '18:00' AND ${horaLocal} < '20:30' THEN 'noche'
          ELSE 'fuera' END`,
        total: sql<number>`count(*)::int`,
      })
      .from(incidents)
      .where(whereClause)
      .groupBy(sql`1`);

    const FRANJAS = [
      { clave: "manana", name: "6:00 a. m. – 12:00 p. m." },
      { clave: "tarde", name: "12:00 p. m. – 6:00 p. m." },
      { clave: "noche", name: "6:00 p. m. – 8:30 p. m." },
      { clave: "fuera", name: "Fuera de horario" },
    ];
    const horasPico = FRANJAS.map((f) => ({
      name: f.name,
      total: franjaRows.find((r) => r.franja === f.clave)?.total || 0,
    }));
        // ── NUEVO: Top 5 momentos más concurridos (día + hora) ──
    const momentosRows = await db
      .select({
        fecha: sql<string>`to_char((${incidents.created_at} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD')`,
        hora: sql<number>`EXTRACT(HOUR FROM (${incidents.created_at} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Bogota')::int`,
        total: sql<number>`count(*)::int`,
      })
      .from(incidents)
      .where(whereClause)
      .groupBy(
        sql`to_char((${incidents.created_at} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Bogota', 'YYYY-MM-DD')`,
        sql`EXTRACT(HOUR FROM (${incidents.created_at} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Bogota')`
      )
      .orderBy(sql`count(*) desc`)
      .limit(5);

    const momentosPico = momentosRows.map((row) => ({
      fecha: row.fecha,
      hora: row.hora,
      horaFormato: `${String(row.hora).padStart(2, "0")}:00`,
      total: row.total,
    }));

    res.json({
      timeline,
      distribution,
      statusCounts,
      ticketsPorTecnico,
      tiempoPorTecnico,
      horasPico,
      momentosPico,
       puntosTotales,
    });

    
  } catch (error) {
    logger.error("Get stats error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al obtener estadísticas" });
  }
}

export async function unreadCount(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const conditions = [
      isNull(incidents.deleted_at),
    ];

    // Si es Admin, cuenta los no vistos por el admin
    if (hasFullAccess(req.user)) {
      // Los que llegaron (Abiertos) y el admin no ha visto
      conditions.push(eq(incidents.estado, "abierto"));
      conditions.push(eq(incidents.visto_por_admin, false));
    } 
    // Si es Técnico, cuenta los que tiene asignados a él
    else if (req.user!.rol === "tecnico") {
      // Sus tickets activos (al asignar pasan a En proceso, así que se cuentan todos los no resueltos)
      conditions.push(eq(incidents.tecnico_id, req.user!.userId));
      conditions.push(ne(incidents.estado, "resuelto"));
    } 
    // Si es un usuario normal, cuenta los suyos propios
    else {
      // Sus reportes que nadie ha tomado todavía
      conditions.push(eq(incidents.estado, "abierto"));
      conditions.push(eq(incidents.user_id, req.user!.userId));
    }

    const [result] = await db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(incidents)
      .where(and(...conditions));

    res.json({ count: result.count });
  } catch (error) {
    logger.error("Unread count error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al obtener notificaciones" });
  }
}

export async function markSeen(
  _req: Request,
  res: Response
): Promise<void> {
  try {
    await db
      .update(incidents)
      .set({ visto_por_admin: true })
      .where(and(
        eq(incidents.visto_por_admin, false),
        eq(incidents.estado, "abierto"),
        isNull(incidents.deleted_at)
      ));

    res.json({ message: "Marcados como vistos" });
  } catch (error) {
    logger.error("Mark seen error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al marcar como vistos" });
  }
}

export async function updateComment(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const { id, commentId } = req.params as { id: string; commentId: string };
    const { texto } = req.body;

    if (!texto || !texto.trim()) {
      res.status(400).json({ error: "El comentario no puede estar vacío" });
      return;
    }

    const [comment] = await db
      .select()
      .from(incidentComments)
      .where(eq(incidentComments.id, commentId))
      .limit(1);

    if (!comment) {
      res.status(404).json({ error: "Comentario no encontrado" });
      return;
    }

    if (comment.incident_id !== id) {
      res.status(400).json({ error: "El comentario no pertenece a este ticket" });
      return;
    }

    const [user] = await db
      .select({ nombre: users.nombre })
      .from(users)
      .where(eq(users.id, req.user!.userId))
      .limit(1);

    const autorActual = user?.nombre || req.user!.documento;
        const esAdmin = hasFullAccess(req.user);

    if (comment.autor !== autorActual && !esAdmin) {
      res.status(403).json({ error: "Solo puedes editar tus propios comentarios" });
      return;
    }

    const [updated] = await db
      .update(incidentComments)
      .set({ texto: texto.trim(), edited_at: new Date() })
      .where(eq(incidentComments.id, commentId))
      .returning();

    res.json(updated);
  } catch (error) {
    logger.error("Update comment error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al editar el comentario" });
  }
}

/**
 * POST /incidents/:id/reabrir
 * Reabre un ticket resuelto. Pueden: el admin, o quien lo resolvió (técnico o desarrollador).
 * Vuelve a En proceso con el mismo responsable. La solución NO se borra:
 * al resolver de nuevo aparece escrita para editarla sobre el mismo texto.
 */
export async function reabrirIncident(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const user = req.user!;

    const [ticket] = await db
      .select({ estado: incidents.estado, cerrado_por: incidents.cerrado_por })
      .from(incidents)
      .where(and(eq(incidents.id, id), isNull(incidents.deleted_at)))
      .limit(1);

    if (!ticket) {
      res.status(404).json({ error: "Incidente no encontrado" });
      return;
    }
    if (ticket.estado !== "resuelto") {
      res.status(400).json({ error: "Solo se puede reabrir un ticket resuelto" });
      return;
    }
    if (!hasFullAccess(user) && ticket.cerrado_por !== user.userId) {
      res.status(403).json({ error: "Solo el administrador o quien resolvió el ticket puede reabrirlo" });
      return;
    }

    const [quien] = await db.select({ nombre: users.nombre }).from(users).where(eq(users.id, user.userId)).limit(1);
    const nombre = quien?.nombre || "Soporte";

    const reabierto = await db.transaction(async (tx) => {
      // El "estado = resuelto" en el where evita que dos personas lo reabran al mismo tiempo
      const [fila] = await tx
        .update(incidents)
        .set({ estado: "en_proceso", cerrado_por: null, fecha_cierre: null, updated_at: new Date() })
        .where(and(eq(incidents.id, id), eq(incidents.estado, "resuelto"), isNull(incidents.deleted_at)))
        .returning();
      if (!fila) return null;

      await tx.insert(incidentComments).values([
        // Nota interna: quién lo reabrió (el punto no la ve)
        { incident_id: id, autor: nombre, autor_id: user.userId, texto: "Reabrió el ticket", tipo: "nota_interna", interno: true },
        // Aviso para el punto, sin nombres
        {
          incident_id: id,
          autor: "Soporte",
          autor_id: null,
          texto: "Tu ticket fue reabierto. Seguimos atendiendo tu caso.",
          tipo: "aviso",
          interno: false,
        },
      ]);
      return fila;
    });

    if (!reabierto) {
      res.status(409).json({ error: "El ticket cambió mientras lo reabrías. Recarga e intenta de nuevo." });
      return;
    }
    res.json(reabierto);
  } catch (error) {
    logger.error("Reabrir ticket error", { error: (error as Error).message });
    res.status(500).json({ error: "Error al reabrir el ticket" });
  }
}
