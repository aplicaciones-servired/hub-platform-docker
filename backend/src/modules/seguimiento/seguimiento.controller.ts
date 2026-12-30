import { Request, Response } from "express";
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "../../db";
import { jornadas, ubicaciones, desplazamientos } from "../../db/schema";
import { logger } from "../../lib/logger";
import { PRECISION_MAXIMA_M, type PuntoUbicacion } from "./seguimiento.schema";
import { estaEnLaSede, obtenerSede } from "./sede";
import { distanciaMetros } from "./geo";
import { avisarSeguimiento } from "./eventos";
import { confirmarPuntoPorPermanencia } from "./puntos";

// Seguimiento de técnicos (TecniRuta), parte del técnico:
// - Recorrido (tabla "jornadas"): empieza solo con el primer "Iniciar ruta" y termina con "Llegué a la sede"
//   (o solo, cuando el celular entra a la sede después de resolver). En la sede no se rastrea.
// - Ubicaciones: mientras el recorrido está activo, el celular envía dónde está.

/** Estados de una visita en los que el técnico está fuera (en camino o en el punto) */
export const VISITA_EN_CURSO = ["en_ruta", "en_sitio"];

/** Solo los técnicos llevan jornada y envían ubicación */
export function esTecnico(rol: string | undefined): boolean {
  return rol === "tecnico";
}

/**
 * Descarta ubicaciones con una hora imposible (reloj del celular mal puesto):
 * más de 24 horas atrás o más de 5 minutos en el futuro.
 * También las imprecisas (más de PRECISION_MAXIMA_M metros de error), que hacen saltar la línea del mapa.
 */
export function puntosValidos<T extends Pick<PuntoUbicacion, "tomada_at"> & { precision_m?: number | null }>(
  puntos: T[],
  ahora = new Date()
): T[] {
  const desde = ahora.getTime() - 24 * 60 * 60 * 1000;
  const hasta = ahora.getTime() + 5 * 60 * 1000;
  return puntos.filter((p) => {
    const t = Date.parse(p.tomada_at);
    const precisa = p.precision_m == null || p.precision_m <= PRECISION_MAXIMA_M;
    return !Number.isNaN(t) && t >= desde && t <= hasta && precisa;
  });
}

/** Más rápido que esto (120 km/h) entre dos puntos seguidos es un salto del GPS, no un movimiento real */
export const VELOCIDAD_MAXIMA_MS = 120 / 3.6;

/**
 * Quita los "saltos" del GPS dentro de un paquete: un punto que implica moverse a más de 120 km/h
 * desde el anterior que se guardó. La app ya los filtra; esto es por si llega de una versión anterior.
 */
export function sinSaltos<T extends { lat: number; lng: number; tomada_at: string }>(puntos: T[]): T[] {
  const ordenados = [...puntos].sort((a, b) => Date.parse(a.tomada_at) - Date.parse(b.tomada_at));
  const salida: T[] = [];
  for (const p of ordenados) {
    const anterior = salida[salida.length - 1];
    if (anterior) {
      const segundos = (Date.parse(p.tomada_at) - Date.parse(anterior.tomada_at)) / 1000;
      if (segundos > 0 && distanciaMetros(anterior, p) / segundos > VELOCIDAD_MAXIMA_MS) continue;
    }
    salida.push(p);
  }
  return salida;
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

/**
 * ¿Ya puede tocar "Llegué a la sede"? Cuando no va en ninguna ruta y ya cerró al menos una
 * en este recorrido (resolvió el ticket).
 */
export function puedeRegresar(vaEnUnaRuta: boolean, rutasCerradas: number): boolean {
  return !vaEnUnaRuta && rutasCerradas > 0;
}

/** ¿El recorrido se cierra solo? Si ya puede regresar y la ubicación está en la sede. */
export function debeCerrarseSolo(
  puede: boolean,
  ultima: { lat: number; lng: number } | null,
  sede: { lat: number; lng: number } | null
): boolean {
  return puede && estaEnLaSede(ultima, sede) === true;
}

/** Abre el recorrido del técnico si no tiene uno (al tocar el primer "Iniciar ruta") */
export async function abrirRecorrido(tecnicoId: string) {
  const actual = await jornadaActiva(tecnicoId);
  if (actual) return actual;
  try {
    const [nuevo] = await db.insert(jornadas).values({ tecnico_id: tecnicoId }).returning();
    return nuevo;
  } catch (error) {
    // Dos toques seguidos: la base de datos no deja abrir dos; se usa el que quedó
    const yaAbierto = await jornadaActiva(tecnicoId);
    if (!yaAbierto) throw error;
    return yaAbierto;
  }
}

/** Cuántas rutas de este recorrido ya se cerraron (ticket resuelto) */
async function rutasCerradas(jornadaId: string): Promise<number> {
  const filas = await db
    .select({ id: desplazamientos.id })
    .from(desplazamientos)
    .where(and(eq(desplazamientos.jornada_id, jornadaId), isNotNull(desplazamientos.fin_at)))
    .limit(1);
  return filas.length;
}

/** La visita en la que el técnico está ahora (en camino o en el punto), o null */
async function visitaEnCurso(tecnicoId: string) {
  const [visita] = await db
    .select({ id: desplazamientos.id, incident_id: desplazamientos.incident_id, estado: desplazamientos.estado })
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
    const tecnicoId = req.user!.userId;
    const jornada = await jornadaActiva(tecnicoId);
    const visita = await visitaEnCurso(tecnicoId);
    const puede = jornada ? puedeRegresar(!!visita, await rutasCerradas(jornada.id)) : false;
    res.json({ jornada, visita_en_curso: visita, puede_regresar: puede });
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
  try {
    res.json({ jornada: await abrirRecorrido(req.user!.userId) });
  } catch (error) {
    logger.error("Iniciar jornada error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo iniciar la jornada" });
  }
}

/** POST /api/seguimiento/jornada/terminar: "Llegué a la sede" (se habilita después de resolver un ticket) */
export async function terminarJornada(req: Request, res: Response): Promise<void> {
  if (!esTecnico(req.user?.rol)) {
    res.status(403).json({ error: SOLO_TECNICOS });
    return;
  }
  const tecnicoId = req.user!.userId;
  try {
    const actual = await jornadaActiva(tecnicoId);
    if (!actual) {
      res.status(409).json({ error: "No tienes un recorrido activo." });
      return;
    }
    if (await visitaEnCurso(tecnicoId)) {
      res.status(409).json({ error: "Primero resuelve el ticket de la ruta en la que estás." });
      return;
    }
    if ((await rutasCerradas(actual.id)) === 0) {
      res.status(409).json({ error: "“Llegué a la sede” se habilita cuando resuelvas un ticket." });
      return;
    }
    const [cerrada] = await db
      .update(jornadas)
      .set({ fin_at: new Date() })
      .where(eq(jornadas.id, actual.id))
      .returning();
    avisarSeguimiento({ tipo: "recorrido", tecnico_id: tecnicoId });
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
      res.status(409).json({ error: "No tienes un recorrido activo.", sin_recorrido: true });
      return;
    }
    const puntos = sinSaltos(puntosValidos(recibidos));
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
          rumbo: p.rumbo ?? null,
          tomada_at: new Date(p.tomada_at),
        }))
      );
      // En el punto: si ya lleva 3 min en el mismo sitio, queda confirmado dónde queda el punto
      if (visita?.estado === "en_sitio") await confirmarPuntoPorPermanencia(visita.id, tecnicoId);
    }
    // Si ya resolvió y entró a la sede (150 m), el recorrido se cierra solo aunque olvide tocar "Llegué a la sede"
    let cerrado = false;
    if (puntos.length > 0) {
      const ultima = [...puntos].sort((a, b) => Date.parse(a.tomada_at) - Date.parse(b.tomada_at))[puntos.length - 1];
      const puede = puedeRegresar(!!(await visitaEnCurso(tecnicoId)), await rutasCerradas(jornada.id));
      if (debeCerrarseSolo(puede, ultima, await obtenerSede())) {
        await db
          .update(jornadas)
          .set({ fin_at: new Date(ultima.tomada_at) })
          .where(and(eq(jornadas.id, jornada.id), isNull(jornadas.fin_at)));
        cerrado = true;
      }
    }
    // Tiempo real: avisar al mapa con la última ubicación (y si el recorrido se cerró solo)
    if (puntos.length > 0) {
      const u = [...puntos].sort((a, b) => Date.parse(a.tomada_at) - Date.parse(b.tomada_at))[puntos.length - 1];
      avisarSeguimiento({
        tipo: cerrado ? "recorrido" : "ubicacion",
        tecnico_id: tecnicoId,
        punto: { lat: u.lat, lng: u.lng, rumbo: u.rumbo ?? null, tomada_at: u.tomada_at },
      });
    }
    res.json({ guardados: puntos.length, descartados: recibidos.length - puntos.length, recorrido_cerrado: cerrado });
  } catch (error) {
    logger.error("Recibir ubicaciones error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo guardar la ubicación" });
  }
}

/** Si el último punto del técnico tiene más de esto, el rumbo ya no se le pega (está desactualizado) */
const RUMBO_PUNTO_MAXIMO_MS = 10 * 60 * 1000;

/**
 * POST /api/seguimiento/rumbo  { rumbo }: el técnico giró el celular (la app lo manda máximo 1 vez por segundo).
 * No crea un punto nuevo (la línea del recorrido no se ensucia): actualiza el rumbo del último punto,
 * para que al recargar el panel el cono siga mirando bien, y avisa al panel para girar el cono al instante.
 */
export async function recibirRumbo(req: Request, res: Response): Promise<void> {
  if (!esTecnico(req.user?.rol)) {
    res.status(403).json({ error: SOLO_TECNICOS });
    return;
  }
  const tecnicoId = req.user!.userId;
  const { rumbo } = req.body as { rumbo: number };
  try {
    const jornada = await jornadaActiva(tecnicoId);
    if (!jornada) {
      res.status(409).json({ error: "No tienes un recorrido activo.", sin_recorrido: true });
      return;
    }
    const [ultimo] = await db
      .select({ id: ubicaciones.id, tomada_at: ubicaciones.tomada_at })
      .from(ubicaciones)
      .where(eq(ubicaciones.jornada_id, jornada.id))
      .orderBy(desc(ubicaciones.tomada_at))
      .limit(1);
    if (ultimo && Date.now() - ultimo.tomada_at.getTime() <= RUMBO_PUNTO_MAXIMO_MS) {
      await db.update(ubicaciones).set({ rumbo }).where(eq(ubicaciones.id, ultimo.id));
    }
    avisarSeguimiento({ tipo: "rumbo", tecnico_id: tecnicoId, rumbo });
    res.json({ ok: true });
  } catch (error) {
    logger.error("Recibir rumbo error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo guardar el rumbo" });
  }
}
