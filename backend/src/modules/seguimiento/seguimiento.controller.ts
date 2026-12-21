import { Request, Response } from "express";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../../db";
import { jornadas, ubicaciones, desplazamientos } from "../../db/schema";
import { logger } from "../../lib/logger";
import type { PuntoUbicacion } from "./seguimiento.schema";

// Seguimiento de técnicos (TecniRuta), parte del técnico:
// - Jornada: "Iniciar jornada" al salir y "Regresé a la sede" al final del día.
// - Ubicaciones: mientras la jornada está activa, el celular envía dónde está.

/** Estados de una visita en los que el técnico está fuera (en camino o en el punto) */
export const VISITA_EN_CURSO = ["en_ruta", "en_sitio"];

/** Solo los técnicos llevan jornada y envían ubicación */
export function esTecnico(rol: string | undefined): boolean {
  return rol === "tecnico";
}

/**
 * Descarta ubicaciones con una hora imposible (reloj del celular mal puesto):
 * más de 24 horas atrás o más de 5 minutos en el futuro.
 */
export function puntosValidos<T extends Pick<PuntoUbicacion, "tomada_at">>(puntos: T[], ahora = new Date()): T[] {
  const desde = ahora.getTime() - 24 * 60 * 60 * 1000;
  const hasta = ahora.getTime() + 5 * 60 * 1000;
  return puntos.filter((p) => {
    const t = Date.parse(p.tomada_at);
    return !Number.isNaN(t) && t >= desde && t <= hasta;
  });
}

/** La jornada que el técnico tiene abierta (o null) */
export async function jornadaActiva(tecnicoId: string) {
  const [jornada] = await db
    .select()
    .from(jornadas)
    .where(and(eq(jornadas.tecnico_id, tecnicoId), isNull(jornadas.fin_at)))
    .limit(1);
  return jornada ?? null;
}

/** La visita en la que el técnico está ahora (en camino o en el punto), o null */
async function visitaEnCurso(tecnicoId: string) {
  const [visita] = await db
    .select({ id: desplazamientos.id, incident_id: desplazamientos.incident_id })
    .from(desplazamientos)
    .where(and(eq(desplazamientos.tecnico_id, tecnicoId), inArray(desplazamientos.estado, VISITA_EN_CURSO)))
    .orderBy(desc(desplazamientos.inicio_at))
    .limit(1);
  return visita ?? null;
}

const SOLO_TECNICOS = "Solo los técnicos llevan jornada.";

/** GET /api/seguimiento/mi-jornada: ¿tengo la jornada iniciada? */
export async function miJornada(req: Request, res: Response): Promise<void> {
  if (!esTecnico(req.user?.rol)) {
    res.status(403).json({ error: SOLO_TECNICOS });
    return;
  }
  try {
    res.json({ jornada: await jornadaActiva(req.user!.userId) });
  } catch (error) {
    logger.error("Mi jornada error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo consultar la jornada" });
  }
}

/** POST /api/seguimiento/jornada/iniciar: "Iniciar jornada". Si ya estaba iniciada, la devuelve igual. */
export async function iniciarJornada(req: Request, res: Response): Promise<void> {
  if (!esTecnico(req.user?.rol)) {
    res.status(403).json({ error: SOLO_TECNICOS });
    return;
  }
  const tecnicoId = req.user!.userId;
  try {
    const actual = await jornadaActiva(tecnicoId);
    if (actual) {
      res.json({ jornada: actual });
      return;
    }
    try {
      const [nueva] = await db.insert(jornadas).values({ tecnico_id: tecnicoId }).returning();
      res.status(201).json({ jornada: nueva });
    } catch (error) {
      // Dos toques seguidos: la base de datos no deja abrir dos jornadas; se devuelve la que quedó
      const yaAbierta = await jornadaActiva(tecnicoId);
      if (!yaAbierta) throw error;
      res.json({ jornada: yaAbierta });
    }
  } catch (error) {
    logger.error("Iniciar jornada error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo iniciar la jornada" });
  }
}

/** POST /api/seguimiento/jornada/terminar: "Regresé a la sede" */
export async function terminarJornada(req: Request, res: Response): Promise<void> {
  if (!esTecnico(req.user?.rol)) {
    res.status(403).json({ error: SOLO_TECNICOS });
    return;
  }
  const tecnicoId = req.user!.userId;
  try {
    const actual = await jornadaActiva(tecnicoId);
    if (!actual) {
      res.status(409).json({ error: "No tienes una jornada iniciada." });
      return;
    }
    if (await visitaEnCurso(tecnicoId)) {
      res.status(409).json({ error: "Primero termina la visita en la que estás." });
      return;
    }
    const [cerrada] = await db
      .update(jornadas)
      .set({ fin_at: new Date() })
      .where(eq(jornadas.id, actual.id))
      .returning();
    res.json({ jornada: cerrada });
  } catch (error) {
    logger.error("Terminar jornada error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo terminar la jornada" });
  }
}

/** POST /api/seguimiento/ubicaciones: el celular envía un paquete de ubicaciones */
export async function recibirUbicaciones(req: Request, res: Response): Promise<void> {
  if (!esTecnico(req.user?.rol)) {
    res.status(403).json({ error: SOLO_TECNICOS });
    return;
  }
  const tecnicoId = req.user!.userId;
  const recibidos = req.body.puntos as PuntoUbicacion[];
  try {
    const jornada = await jornadaActiva(tecnicoId);
    if (!jornada) {
      res.status(409).json({ error: "Inicia la jornada para enviar tu ubicación." });
      return;
    }
    const puntos = puntosValidos(recibidos);
    if (puntos.length > 0) {
      // Si el técnico va en una visita, sus puntos quedan marcados con ella
      const visita = await visitaEnCurso(tecnicoId);
      await db.insert(ubicaciones).values(
        puntos.map((p) => ({
          tecnico_id: tecnicoId,
          jornada_id: jornada.id,
          desplazamiento_id: visita?.id ?? null,
          lat: p.lat,
          lng: p.lng,
          precision_m: p.precision_m ?? null,
          tomada_at: new Date(p.tomada_at),
        }))
      );
    }
    res.json({ guardados: puntos.length, descartados: recibidos.length - puntos.length });
  } catch (error) {
    logger.error("Recibir ubicaciones error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo guardar la ubicación" });
  }
}
