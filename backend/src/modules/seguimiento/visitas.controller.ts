import { Request, Response } from "express";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../../db";
import { desplazamientos, incidents, puntoUbicaciones, users } from "../../db/schema";
import { logger } from "../../lib/logger";
import { abrirRecorrido, esTecnico, VISITA_EN_CURSO } from "./seguimiento.controller";
import { estaEnLaSede, obtenerSede } from "./sede";
import { avisarAlPunto, codigoCorto } from "../incidents/avisos";
import { avisarSeguimiento } from "./eventos";
import { guardarUbicacionPunto } from "./puntos";

// Seguimiento de técnicos (TecniRuta): las VISITAS (tabla desplazamientos).
// 1. El coordinador toca "Enviar a desplazamiento" en un ticket que ya tiene técnico → "enviado"
// 2. El técnico toca "Iniciar ruta" → "en_ruta"   (el ticket pasa a En proceso)
// 3. "Llegué al punto" → "en_sitio"               (se guarda dónde queda el punto)
// 4. "Terminé" → "terminado"                      (el ticket ya debe estar resuelto)
// El coordinador puede cancelar una visita que no ha terminado → "cancelado"

/** Visita que todavía no termina: enviada, en camino o en el punto */
export const VISITA_ABIERTA = ["enviado", ...VISITA_EN_CURSO];

export type AccionVisita = "iniciar" | "llegue" | "terminar" | "cancelar";

/** Desde qué estados se puede hacer cada acción */
const SE_PUEDE_DESDE: Record<AccionVisita, string[]> = {
  iniciar: ["enviado"],
  llegue: ["en_ruta"],
  terminar: ["en_sitio"],
  cancelar: VISITA_ABIERTA,
};

/** A qué estado queda la visita después de cada acción */
export const ESTADO_DESPUES: Record<AccionVisita, string> = {
  iniciar: "en_ruta",
  llegue: "en_sitio",
  terminar: "terminado",
  cancelar: "cancelado",
};

const NO_SE_PUEDE: Record<AccionVisita, string> = {
  iniciar: "Esta visita ya se inició o ya terminó.",
  llegue: 'Primero toca "Iniciar ruta".',
  terminar: 'Primero toca "Llegué al punto".',
  cancelar: "Esta visita ya terminó.",
};

/** ¿Se puede hacer esta acción con la visita en este estado? null = sí; si no, el motivo */
export function motivoNoPuedeCambiar(accion: AccionVisita, estado: string): string | null {
  return SE_PUEDE_DESDE[accion].includes(estado) ? null : NO_SE_PUEDE[accion];
}

/** ¿Se puede enviar este ticket a desplazamiento? null = sí; si no, el motivo */
export function motivoNoPuedeEnviar(
  ticket: { estado: string; tecnico_id: string | null; en_area_desarrollo: boolean | null },
  yaTieneVisitaAbierta: boolean
): string | null {
  if (ticket.estado === "resuelto") return "El ticket ya está resuelto.";
  if (ticket.en_area_desarrollo) return "El ticket está en el Área de Desarrollo.";
  if (!ticket.tecnico_id) return "Primero asigna un técnico al ticket.";
  if (yaTieneVisitaAbierta) return "Este ticket ya tiene una visita en curso.";
  return null;
}

async function buscarTicket(id: string) {
  const [ticket] = await db
    .select()
    .from(incidents)
    .where(and(eq(incidents.id, id), isNull(incidents.deleted_at)))
    .limit(1);
  return ticket;
}

async function visitaAbiertaDelTicket(incidentId: string) {
  const [visita] = await db
    .select()
    .from(desplazamientos)
    .where(and(eq(desplazamientos.incident_id, incidentId), inArray(desplazamientos.estado, VISITA_ABIERTA)))
    .limit(1);
  return visita ?? null;
}

// ─────────────── Coordinador ───────────────

/** POST /api/seguimiento/desplazamientos  { incident_id }: "Enviar a desplazamiento" */
export async function enviarADesplazamiento(req: Request, res: Response): Promise<void> {
  const { incident_id } = req.body as { incident_id: string };
  try {
    const ticket = await buscarTicket(incident_id);
    if (!ticket) {
      res.status(404).json({ error: "Ticket no encontrado" });
      return;
    }
    const motivo = motivoNoPuedeEnviar(ticket, !!(await visitaAbiertaDelTicket(incident_id)));
    if (motivo) {
      res.status(409).json({ error: motivo });
      return;
    }
    const [visita] = await db
      .insert(desplazamientos)
      .values({ incident_id, tecnico_id: ticket.tecnico_id!, enviado_por_id: req.user!.userId })
      .returning();
    avisarSeguimiento({ tipo: "visita", tecnico_id: visita.tecnico_id });
    res.status(201).json({ visita });
  } catch (error) {
    logger.error("Enviar a desplazamiento error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo enviar a desplazamiento" });
  }
}

/** GET /api/seguimiento/tickets/:incidentId/visita: la última visita del ticket (o null) */
export async function visitaDelTicket(req: Request, res: Response): Promise<void> {
  try {
    const [visita] = await db
      .select({
        id: desplazamientos.id,
        estado: desplazamientos.estado,
        tecnico_id: desplazamientos.tecnico_id,
        tecnico_nombre: users.nombre,
        enviado_at: desplazamientos.enviado_at,
        inicio_at: desplazamientos.inicio_at,
        llegada_at: desplazamientos.llegada_at,
        fin_at: desplazamientos.fin_at,
        inicio_direccion: desplazamientos.inicio_direccion,
        sale_de_sede: desplazamientos.sale_de_sede,
      })
      .from(desplazamientos)
      .leftJoin(users, eq(users.id, desplazamientos.tecnico_id))
      .where(eq(desplazamientos.incident_id, String(req.params.incidentId)))
      .orderBy(desc(desplazamientos.enviado_at))
      .limit(1);
    res.json({ visita: visita ?? null });
  } catch (error) {
    logger.error("Visita del ticket error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo consultar la visita" });
  }
}

// ─────────────── Técnico ───────────────

/** GET /api/seguimiento/mis-visitas: las visitas que el técnico tiene por hacer o haciendo */
export async function misVisitas(req: Request, res: Response): Promise<void> {
  if (!esTecnico(req.user?.rol)) {
    res.status(403).json({ error: "Solo los técnicos tienen visitas." });
    return;
  }
  try {
    const visitas = await db
      .select({
        id: desplazamientos.id,
        estado: desplazamientos.estado,
        enviado_at: desplazamientos.enviado_at,
        inicio_at: desplazamientos.inicio_at,
        llegada_at: desplazamientos.llegada_at,
        incident_id: incidents.id,
        punto_venta: incidents.punto_venta,
        descripcion: incidents.descripcion,
        categoria: incidents.categoria,
        telefono: incidents.telefono,
        estado_ticket: incidents.estado,
        // Dónde queda el punto, si ya se aprendió en una visita anterior
        punto_lat: puntoUbicaciones.lat,
        punto_lng: puntoUbicaciones.lng,
      })
      .from(desplazamientos)
      .innerJoin(incidents, eq(incidents.id, desplazamientos.incident_id))
      .leftJoin(puntoUbicaciones, eq(puntoUbicaciones.user_id, incidents.user_id))
      .where(and(eq(desplazamientos.tecnico_id, req.user!.userId), inArray(desplazamientos.estado, VISITA_ABIERTA)))
      .orderBy(desc(desplazamientos.enviado_at));
    res.json({ visitas });
  } catch (error) {
    logger.error("Mis visitas error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudieron consultar las visitas" });
  }
}

/**
 * La hora de "Llegué al punto". Si el técnico no tenía señal, la app envía después la hora en que tocó el botón.
 * Se usa esa hora si es creíble: no en el futuro (5 min de margen), no antes de iniciar la ruta y no de hace más de 24 h.
 * Si no llegó o no es creíble, se usa la hora del servidor.
 */
export function horaDeLlegada(hora: string | undefined, inicioRuta: Date | null, ahora = new Date()): Date {
  if (!hora) return ahora;
  const t = Date.parse(hora);
  if (Number.isNaN(t)) return ahora;
  if (t > ahora.getTime() + 5 * 60 * 1000) return ahora;
  if (t < ahora.getTime() - 24 * 60 * 60 * 1000) return ahora;
  if (inicioRuta && t < inicioRuta.getTime()) return ahora;
  return new Date(t);
}

/**
 * Cambia el estado de una visita (iniciar, llegué, terminar o cancelar).
 * Solo el técnico de la visita (o el coordinador, para cancelar).
 */
async function cambiarVisita(req: Request, res: Response, accion: AccionVisita): Promise<void> {
  const usuario = req.user!;
  const id = String(req.params.id);
  try {
    const [visita] = await db.select().from(desplazamientos).where(eq(desplazamientos.id, id)).limit(1);
    if (!visita) {
      res.status(404).json({ error: "Visita no encontrada" });
      return;
    }
    if (accion !== "cancelar" && visita.tecnico_id !== usuario.userId) {
      res.status(403).json({ error: "Esta visita es de otro técnico." });
      return;
    }
    // "Terminé" cuando la visita ya se cerró sola (el ticket se resolvió): no es un error
    if (accion === "terminar" && visita.estado === "terminado") {
      res.json({ visita });
      return;
    }
    const motivo = motivoNoPuedeCambiar(accion, visita.estado);
    if (motivo) {
      res.status(409).json({ error: motivo });
      return;
    }

    const cambios: Partial<typeof desplazamientos.$inferInsert> = { estado: ESTADO_DESPUES[accion] };
    const ahora = new Date();

    if (accion === "iniciar") {
      const [otra] = await db
        .select({ id: desplazamientos.id })
        .from(desplazamientos)
        .where(and(eq(desplazamientos.tecnico_id, usuario.userId), inArray(desplazamientos.estado, VISITA_EN_CURSO)))
        .limit(1);
      if (otra) {
        res.status(409).json({ error: "Ya vas en otra ruta. Resuelve ese ticket primero." });
        return;
      }
      // El primer "Iniciar ruta" abre el recorrido (desde aquí se rastrea la ubicación)
      const jornada = await abrirRecorrido(usuario.userId);
      cambios.inicio_at = ahora;
      cambios.jornada_id = jornada.id;
      // Desde dónde sale este tramo: la sede (a 150 m o menos) o la dirección donde está
      const { lat, lng, direccion } = req.body as { lat?: number; lng?: number; direccion?: string };
      const aqui = typeof lat === "number" && typeof lng === "number" ? { lat, lng } : null;
      if (aqui) {
        cambios.inicio_lat = aqui.lat;
        cambios.inicio_lng = aqui.lng;
      }
      if (direccion) cambios.inicio_direccion = direccion;
      cambios.sale_de_sede = estaEnLaSede(aqui, await obtenerSede());
    }

    if (accion === "llegue") {
      const { lat, lng, hora } = req.body as { lat?: number; lng?: number; hora?: string };
      cambios.llegada_at = horaDeLlegada(hora, visita.inicio_at);
      if (typeof lat === "number" && typeof lng === "number") {
        cambios.llegada_lat = lat;
        cambios.llegada_lng = lng;
      }
    }

    if (accion === "terminar") {
      const ticket = await buscarTicket(visita.incident_id);
      if (ticket && ticket.estado !== "resuelto") {
        res.status(409).json({ error: "Primero resuelve el ticket." });
        return;
      }
      cambios.fin_at = ahora;
    }

    if (accion === "cancelar") cambios.fin_at = ahora;

    // Solo cambia si nadie la cambió mientras tanto (dos toques seguidos)
    const [actualizada] = await db
      .update(desplazamientos)
      .set(cambios)
      .where(and(eq(desplazamientos.id, id), eq(desplazamientos.estado, visita.estado)))
      .returning();
    if (!actualizada) {
      res.status(409).json({ error: "La visita cambió mientras tanto. Actualiza la pantalla." });
      return;
    }

    // Al iniciar la ruta, el ticket pasa a En proceso (si estaba Abierto o Pendiente)
    // y el punto recibe el aviso "El técnico va en camino"
    if (accion === "iniciar") {
      await db
        .update(incidents)
        .set({ estado: "en_proceso", updated_at: ahora })
        .where(and(eq(incidents.id, visita.incident_id), inArray(incidents.estado, ["abierto", "pendiente"])));
      const ticket = await buscarTicket(visita.incident_id);
      if (ticket) {
        const texto = `El técnico va en camino a tu punto para atender tu reporte #TK-${codigoCorto(ticket.id)}.`;
        await avisarAlPunto({
          userId: ticket.user_id,
          ticketId: ticket.id,
          tipo: "informativo",
          texto,
          push: { titulo: "El técnico va en camino", cuerpo: texto },
        });
      }
    }

    // Al llegar, se guarda dónde queda el punto como PROVISIONAL (solo si no tiene una confirmada):
    // si el técnico se queda 3 min en el sitio, se confirma sola (ver puntos.ts)
    // Si guardar el punto falla, la llegada igual queda registrada: solo se anota en el log
    if (accion === "llegue") {
      const { lat, lng } = req.body as { lat?: number; lng?: number };
      try {
        const ticket = await buscarTicket(visita.incident_id);
        if (ticket && typeof lat === "number" && typeof lng === "number") {
          await guardarUbicacionPunto(ticket.user_id, { lat, lng }, "llegue", usuario.userId);
        }
      } catch (error) {
        logger.warn("No se pudo guardar la ubicación del punto al llegar", { error: (error as Error).message });
      }
    }

    // Tiempo real: el mapa del coordinador muestra el paso al instante (salió, llegó, terminó o se canceló)
    avisarSeguimiento({ tipo: "visita", tecnico_id: actualizada.tecnico_id });
    res.json({ visita: actualizada });
  } catch (error) {
    logger.error("Cambiar visita error", { accion, error: (error as Error).message });
    res.status(500).json({ error: "No se pudo actualizar la visita" });
  }
}

/** ¿Puede el técnico iniciar ruta en este ticket? null = sí; si no, el motivo */
export function motivoNoPuedeIniciarRuta(
  ticket: { estado: string; tecnico_id: string | null; en_area_desarrollo: boolean | null },
  tecnicoId: string
): string | null {
  if (ticket.tecnico_id !== tecnicoId) return "Este ticket no está asignado a ti.";
  if (ticket.estado === "resuelto") return "El ticket ya está resuelto.";
  if (ticket.en_area_desarrollo) return "El ticket está en el Área de Desarrollo.";
  return null;
}

/**
 * POST /api/seguimiento/tickets/:incidentId/iniciar-ruta  { lat?, lng?, direccion? }
 * "Iniciar ruta" en cualquier ticket del técnico: crea la visita (o usa la que ya estaba enviada) y la inicia.
 */
export async function iniciarRutaTicket(req: Request, res: Response): Promise<void> {
  if (!esTecnico(req.user?.rol)) {
    res.status(403).json({ error: "Solo los técnicos inician rutas." });
    return;
  }
  const tecnicoId = req.user!.userId;
  const incidentId = String(req.params.incidentId);
  try {
    const ticket = await buscarTicket(incidentId);
    if (!ticket) {
      res.status(404).json({ error: "Ticket no encontrado" });
      return;
    }
    const motivo = motivoNoPuedeIniciarRuta(ticket, tecnicoId);
    if (motivo) {
      res.status(409).json({ error: motivo });
      return;
    }
    let visita = await visitaAbiertaDelTicket(incidentId);
    if (visita && visita.estado !== "enviado") {
      res.status(409).json({ error: "Este ticket ya tiene la ruta iniciada." });
      return;
    }
    if (!visita) {
      [visita] = await db
        .insert(desplazamientos)
        .values({ incident_id: incidentId, tecnico_id: tecnicoId, enviado_por_id: tecnicoId })
        .returning();
    }
    req.params.id = visita.id;
    await cambiarVisita(req, res, "iniciar");
    // Si no se pudo iniciar (ya va en otra ruta), la visita recién creada no se deja colgando
    if (res.statusCode >= 400 && visita.enviado_por_id === tecnicoId) {
      await db
        .delete(desplazamientos)
        .where(and(eq(desplazamientos.id, visita.id), eq(desplazamientos.estado, "enviado")));
    }
  } catch (error) {
    logger.error("Iniciar ruta del ticket error", { error: (error as Error).message });
    if (!res.headersSent) res.status(500).json({ error: "No se pudo iniciar la ruta" });
  }
}

/** POST /api/seguimiento/visitas/:id/iniciar: "Iniciar ruta" */
export const iniciarVisita = (req: Request, res: Response) => cambiarVisita(req, res, "iniciar");
/** POST /api/seguimiento/visitas/:id/llegue  { lat?, lng? }: "Llegué al punto" */
export const llegueVisita = (req: Request, res: Response) => cambiarVisita(req, res, "llegue");
/** POST /api/seguimiento/visitas/:id/terminar: "Terminé" (después de resolver el ticket) */
export const terminarVisita = (req: Request, res: Response) => cambiarVisita(req, res, "terminar");
/** POST /api/seguimiento/visitas/:id/cancelar: el coordinador cancela la visita */
export const cancelarVisita = (req: Request, res: Response) => cambiarVisita(req, res, "cancelar");
