import { Request, Response } from "express";
import { and, asc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "../../db";
import { desplazamientos, incidents, puntoUbicaciones, ubicaciones, users } from "../../db/schema";
import { logger } from "../../lib/logger";
import { distanciaMetros } from "./geo";
import { avisarSeguimiento } from "./eventos";

// Dónde queda cada punto de venta (tabla punto_ubicaciones). La app lo va aprendiendo sola:
// 1. "Llegué" deja una ubicación PROVISIONAL (puede venir de la moto, todavía andando).
// 2. Si el técnico se queda 3 minutos en el mismo sitio (40 m), ese sitio queda CONFIRMADO.
//    Si el punto se cambió de lugar, la próxima visita lo corrige sola: gana el técnico,
//    porque es quien está en el punto en ese momento.
// 3. El coordinador también puede ubicarlo o moverlo a mano en el panel.
// El número de sucursal y el nombre no se guardan aquí: salen de la cuenta del punto (users).

export type OrigenPunto = "llegue" | "permanencia" | "manual";

/** Cuánto tiempo seguido tiene que quedarse el técnico en el mismo sitio para confirmar el punto */
export const PERMANENCIA_MINIMA_MS = 3 * 60 * 1000;
/** Qué tan cerca deben estar los puntos GPS entre sí para contar como "el mismo sitio" */
export const RADIO_PERMANENCIA_M = 40;
/** Solo se usan lecturas buenas (en un local el GPS puede dar 30-50 m de error) */
export const PRECISION_PERMANENCIA_M = 30;
/** Si la ubicación confirmada casi no cambia, no se vuelve a escribir */
const CAMBIO_MINIMO_M = 3;

interface PuntoGps {
  lat: number;
  lng: number;
  tomada_at: string | Date;
  precision_m?: number | null;
}

function mediana(valores: number[]): number {
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

const hora = (p: PuntoGps) => new Date(p.tomada_at).getTime();

/**
 * ¿El técnico se quedó en un mismo sitio el tiempo suficiente? Devuelve el centro de ese sitio o null.
 * - Solo usa lecturas precisas.
 * - Toma el centro (mediana: un dato loco no lo mueve) y se queda con los puntos a 40 m o menos de él.
 * - Esos puntos deben cubrir al menos 3 minutos (de la primera a la última lectura) y ser 3 o más.
 * - Si llegó caminando o en moto, lo del camino queda por fuera del radio y no cuenta.
 */
export function centroDePermanencia(
  puntos: PuntoGps[],
  minimoMs = PERMANENCIA_MINIMA_MS,
  radioM = RADIO_PERMANENCIA_M
): { lat: number; lng: number } | null {
  const buenos = puntos.filter((p) => p.precision_m == null || p.precision_m <= PRECISION_PERMANENCIA_M);
  if (buenos.length < 3) return null;
  // Dos pasadas: la segunda recalcula el centro solo con los puntos del sitio (sin el camino)
  let centro = { lat: mediana(buenos.map((p) => p.lat)), lng: mediana(buenos.map((p) => p.lng)) };
  let enElSitio = buenos;
  for (let i = 0; i < 2; i++) {
    enElSitio = buenos.filter((p) => distanciaMetros(centro, p) <= radioM);
    if (enElSitio.length < 3) return null;
    centro = { lat: mediana(enElSitio.map((p) => p.lat)), lng: mediana(enElSitio.map((p) => p.lng)) };
  }
  const horas = enElSitio.map(hora);
  if (Math.max(...horas) - Math.min(...horas) < minimoMs) return null;
  return centro;
}

/**
 * ¿Se cambia la ubicación guardada? Reglas:
 * - "llegue" (provisional) solo si no hay ninguna o la que hay también es provisional.
 * - "permanencia" y "manual" siempre (gana quien está en el punto o el coordinador).
 */
export function debeReemplazar(nuevo: OrigenPunto, actual: OrigenPunto | null): boolean {
  if (nuevo === "llegue") return actual === null || actual === "llegue";
  return true;
}

/** Guarda la ubicación del punto si las reglas lo permiten. Devuelve true si cambió. */
export async function guardarUbicacionPunto(
  userId: string,
  lugar: { lat: number; lng: number },
  origen: OrigenPunto,
  porId: string
): Promise<boolean> {
  const [actual] = await db
    .select({ lat: puntoUbicaciones.lat, lng: puntoUbicaciones.lng, origen: puntoUbicaciones.origen })
    .from(puntoUbicaciones)
    .where(eq(puntoUbicaciones.user_id, userId))
    .limit(1);
  if (!debeReemplazar(origen, (actual?.origen as OrigenPunto) ?? null)) return false;
  // Confirmado y casi en el mismo sitio: no se reescribe cada 5 s mientras el técnico sigue ahí
  if (actual && origen === "permanencia" && actual.origen === "permanencia" && distanciaMetros(actual, lugar) < CAMBIO_MINIMO_M) {
    return false;
  }
  const datos = { lat: lugar.lat, lng: lugar.lng, origen, actualizada_por_id: porId, actualizada_at: new Date() };
  await db
    .insert(puntoUbicaciones)
    .values({ user_id: userId, ...datos })
    .onConflictDoUpdate({ target: puntoUbicaciones.user_id, set: datos });
  avisarSeguimiento({ tipo: "punto", tecnico_id: null });
  return true;
}

/**
 * Llamado cada vez que llegan ubicaciones de un técnico que está "en el punto":
 * si ya completó 3 minutos en el mismo sitio desde que tocó "Llegué", confirma la ubicación del punto.
 * Nunca falla hacia afuera: es un extra, no debe romper el guardado de las ubicaciones.
 */
export async function confirmarPuntoPorPermanencia(visitaId: string, tecnicoId: string): Promise<void> {
  try {
    const [visita] = await db
      .select({ llegada_at: desplazamientos.llegada_at, estado: desplazamientos.estado, user_id: incidents.user_id })
      .from(desplazamientos)
      .innerJoin(incidents, eq(incidents.id, desplazamientos.incident_id))
      .where(eq(desplazamientos.id, visitaId))
      .limit(1);
    if (!visita || visita.estado !== "en_sitio" || !visita.llegada_at) return;
    const puntos = await db
      .select({
        lat: ubicaciones.lat,
        lng: ubicaciones.lng,
        precision_m: ubicaciones.precision_m,
        tomada_at: ubicaciones.tomada_at,
      })
      .from(ubicaciones)
      .where(and(eq(ubicaciones.desplazamiento_id, visitaId), gte(ubicaciones.tomada_at, visita.llegada_at)))
      .orderBy(asc(ubicaciones.tomada_at));
    const centro = centroDePermanencia(puntos);
    if (centro) await guardarUbicacionPunto(visita.user_id, centro, "permanencia", tecnicoId);
  } catch (error) {
    logger.warn("Confirmar punto por permanencia falló", { error: (error as Error).message });
  }
}

const actualizador = alias(users, "actualizador");

/** GET /api/seguimiento/puntos: todos los puntos de venta que ya tienen ubicación (para la capa del mapa) */
export async function puntosEnMapa(_req: Request, res: Response): Promise<void> {
  try {
    const filas = await db
      .select({
        user_id: puntoUbicaciones.user_id,
        sucursal: users.documento,
        nombre: users.nombre,
        lat: puntoUbicaciones.lat,
        lng: puntoUbicaciones.lng,
        origen: puntoUbicaciones.origen,
        actualizada_at: puntoUbicaciones.actualizada_at,
        actualizada_por: actualizador.nombre,
      })
      .from(puntoUbicaciones)
      .innerJoin(users, eq(users.id, puntoUbicaciones.user_id))
      .leftJoin(actualizador, eq(actualizador.id, puntoUbicaciones.actualizada_por_id))
      .where(isNull(users.deleted_at))
      .orderBy(asc(users.documento));
    res.json({ puntos: filas });
  } catch (error) {
    logger.error("Puntos en mapa error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudieron cargar los puntos de venta" });
  }
}

/**
 * GET /api/seguimiento/puntos/buscar?q=315: busca por número de sucursal o nombre (para el buscador del panel).
 * Trae también los que todavía no tienen ubicación, para poder ubicarlos a mano.
 */
export async function buscarPuntos(req: Request, res: Response): Promise<void> {
  const q = String(req.query.q ?? "").trim();
  if (q.length < 1) {
    res.json({ puntos: [] });
    return;
  }
  try {
    const termino = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const filas = await db
      .select({
        user_id: users.id,
        sucursal: users.documento,
        nombre: users.nombre,
        lat: puntoUbicaciones.lat,
        lng: puntoUbicaciones.lng,
        origen: puntoUbicaciones.origen,
      })
      .from(users)
      .leftJoin(puntoUbicaciones, eq(puntoUbicaciones.user_id, users.id))
      .where(
        and(
          isNull(users.deleted_at),
          inArray(users.rol, ["user", "asesor"]),
          sql`(${users.documento} ILIKE ${termino} OR ${users.nombre} ILIKE ${termino})`
        )
      )
      .orderBy(sql`CASE WHEN ${users.documento} = ${q} THEN 0 ELSE 1 END`, asc(users.documento))
      .limit(8);
    res.json({ puntos: filas });
  } catch (error) {
    logger.error("Buscar puntos error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo buscar el punto" });
  }
}

/** PUT /api/seguimiento/puntos/:id  { lat, lng }: el coordinador ubica o mueve un punto a mano */
export async function moverPunto(req: Request, res: Response): Promise<void> {
  const { id } = req.params as { id: string };
  const { lat, lng } = req.body as { lat: number; lng: number };
  try {
    const [punto] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, id), isNull(users.deleted_at), inArray(users.rol, ["user", "asesor"])))
      .limit(1);
    if (!punto) {
      res.status(404).json({ error: "No existe ese punto de venta" });
      return;
    }
    await guardarUbicacionPunto(id, { lat, lng }, "manual", req.user!.userId);
    res.json({ ok: true });
  } catch (error) {
    logger.error("Mover punto error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo mover el punto" });
  }
}

/**
 * DELETE /api/seguimiento/puntos/:id: el coordinador quita un punto del mapa (provisional, confirmado o a mano).
 * Solo se borra la ubicación: la cuenta del punto, sus tickets y los recorridos quedan igual.
 * Si el punto sigue existiendo, se vuelve a aprender solo: Llegué (provisional) y 3 min en el sitio (confirmado).
 */
export async function quitarPunto(req: Request, res: Response): Promise<void> {
  const { id } = req.params as { id: string };
  try {
    const borrados = await db
      .delete(puntoUbicaciones)
      .where(eq(puntoUbicaciones.user_id, id))
      .returning({ user_id: puntoUbicaciones.user_id });
    if (borrados.length === 0) {
      res.status(404).json({ error: "Ese punto no está en el mapa" });
      return;
    }
    avisarSeguimiento({ tipo: "punto", tecnico_id: null });
    res.json({ ok: true });
  } catch (error) {
    logger.error("Quitar punto error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo quitar el punto del mapa" });
  }
}
