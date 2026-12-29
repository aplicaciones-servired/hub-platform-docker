import { Request, Response } from "express";
import { and, asc, desc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { db } from "../../db";
import { desplazamientos, incidents, jornadas, puntoUbicaciones, ubicaciones, users } from "../../db/schema";
import { logger } from "../../lib/logger";
import { colombiaDayEnd, colombiaDayStart } from "../../lib/dates";
import { VISITA_ABIERTA } from "./visitas.controller";
import { distanciaMetros } from "./geo";
import { obtenerSede } from "./sede";

// Seguimiento de técnicos (TecniRuta): datos para el MAPA del coordinador (solo administrador).
// - /tecnicos: dónde está cada técnico ahora, si tiene la jornada iniciada y sus visitas abiertas.
// - /tecnicos/:id/ruta?fecha=AAAA-MM-DD: todo el recorrido de ese día.

/** Si la última ubicación tiene más de 2 minutos, el técnico se muestra en gris ("sin señal") */
export const MINUTOS_SIN_SENAL = 2;

/** ¿El técnico está enviando su ubicación ahora? */
export function estaConectado(ultimaUbicacion: Date | null | undefined, ahora = new Date()): boolean {
  if (!ultimaUbicacion) return false;
  return ahora.getTime() - ultimaUbicacion.getTime() <= MINUTOS_SIN_SENAL * 60 * 1000;
}

/** Hoy en Colombia como "AAAA-MM-DD" (Colombia es UTC-5 todo el año) */
export function hoyEnColombia(ahora = new Date()): string {
  return new Date(ahora.getTime() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export { distanciaMetros };

/**
 * Aligera el recorrido para el mapa: quita los puntos a menos de 4 m del anterior
 * (técnico quieto en un punto). Siempre deja el primero y el último.
 * Antes eran 10 m; con la app tomando un punto cada ~5 m, 10 m borraba las esquinas.
 */
export function simplificarRuta<T extends { lat: number; lng: number }>(puntos: T[], minMetros = 4): T[] {
  if (puntos.length <= 2) return puntos;
  const salida: T[] = [puntos[0]];
  for (let i = 1; i < puntos.length - 1; i++) {
    if (distanciaMetros(salida[salida.length - 1], puntos[i]) >= minMetros) salida.push(puntos[i]);
  }
  salida.push(puntos[puntos.length - 1]);
  return salida;
}

/** GET /api/seguimiento/tecnicos: todos los técnicos con su última ubicación, jornada y visitas abiertas */
export async function tecnicosEnMapa(_req: Request, res: Response): Promise<void> {
  try {
    const ahora = new Date();
    const hace24h = new Date(ahora.getTime() - 24 * 60 * 60 * 1000);

    const [tecnicos, ultimas, abiertas, visitas, sede] = await Promise.all([
      db
        .select({ id: users.id, nombre: users.nombre })
        .from(users)
        .where(and(eq(users.rol, "tecnico"), eq(users.estado, "activo"), isNull(users.deleted_at)))
        .orderBy(asc(users.nombre)),
      // La última ubicación de cada técnico (de las últimas 24 horas)
      db
        .selectDistinctOn([ubicaciones.tecnico_id], {
          tecnico_id: ubicaciones.tecnico_id,
          lat: ubicaciones.lat,
          lng: ubicaciones.lng,
          precision_m: ubicaciones.precision_m,
          rumbo: ubicaciones.rumbo,
          tomada_at: ubicaciones.tomada_at,
        })
        .from(ubicaciones)
        .where(gte(ubicaciones.tomada_at, hace24h))
        .orderBy(ubicaciones.tecnico_id, desc(ubicaciones.tomada_at)),
      db.select().from(jornadas).where(isNull(jornadas.fin_at)),
      db
        .select({
          id: desplazamientos.id,
          tecnico_id: desplazamientos.tecnico_id,
          estado: desplazamientos.estado,
          enviado_at: desplazamientos.enviado_at,
          inicio_at: desplazamientos.inicio_at,
          llegada_at: desplazamientos.llegada_at,
          incident_id: incidents.id,
          punto_venta: incidents.punto_venta,
          descripcion: incidents.descripcion,
          punto_lat: puntoUbicaciones.lat,
          punto_lng: puntoUbicaciones.lng,
        })
        .from(desplazamientos)
        .innerJoin(incidents, eq(incidents.id, desplazamientos.incident_id))
        .leftJoin(puntoUbicaciones, eq(puntoUbicaciones.user_id, incidents.user_id))
        .where(inArray(desplazamientos.estado, VISITA_ABIERTA))
        .orderBy(asc(desplazamientos.enviado_at)),
      obtenerSede(),
    ]);

    const resultado = tecnicos.map((t) => {
      const ultima = ultimas.find((u) => u.tecnico_id === t.id) ?? null;
      const jornada = abiertas.find((j) => j.tecnico_id === t.id) ?? null;
      return {
        id: t.id,
        nombre: t.nombre,
        jornada_inicio: jornada?.inicio_at ?? null,
        en_jornada: !!jornada,
        conectado: !!jornada && estaConectado(ultima?.tomada_at, ahora),
        ultima_ubicacion: ultima
          ? { lat: ultima.lat, lng: ultima.lng, precision_m: ultima.precision_m, rumbo: ultima.rumbo, tomada_at: ultima.tomada_at }
          : null,
        visitas: visitas.filter((v) => v.tecnico_id === t.id),
      };
    });

    res.json({ tecnicos: resultado, sede, actualizado_at: ahora });
  } catch (error) {
    logger.error("Técnicos en mapa error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo cargar el mapa" });
  }
}

/** GET /api/seguimiento/tecnicos/:id/ruta?fecha=AAAA-MM-DD: el recorrido de un técnico en un día */
export async function rutaDelDia(req: Request, res: Response): Promise<void> {
  const tecnicoId = String(req.params.id);
  const query = (req.validatedQuery ?? {}) as { fecha?: string };
  const fecha = query.fecha ?? hoyEnColombia();
  const desde = colombiaDayStart(fecha);
  const hasta = colombiaDayEnd(fecha);
  try {
    const [tecnico] = await db
      .select({ id: users.id, nombre: users.nombre })
      .from(users)
      .where(and(eq(users.id, tecnicoId), eq(users.rol, "tecnico")))
      .limit(1);
    if (!tecnico) {
      res.status(404).json({ error: "Técnico no encontrado" });
      return;
    }

    const [puntos, jornadasDelDia, visitasDelDia, sede] = await Promise.all([
      db
        .select({
          lat: ubicaciones.lat,
          lng: ubicaciones.lng,
          tomada_at: ubicaciones.tomada_at,
          desplazamiento_id: ubicaciones.desplazamiento_id,
        })
        .from(ubicaciones)
        .where(
          and(eq(ubicaciones.tecnico_id, tecnicoId), gte(ubicaciones.tomada_at, desde), lte(ubicaciones.tomada_at, hasta))
        )
        .orderBy(asc(ubicaciones.tomada_at))
        .limit(20000),
      db
        .select()
        .from(jornadas)
        .where(and(eq(jornadas.tecnico_id, tecnicoId), gte(jornadas.inicio_at, desde), lte(jornadas.inicio_at, hasta)))
        .orderBy(asc(jornadas.inicio_at)),
      db
        .select({
          id: desplazamientos.id,
          estado: desplazamientos.estado,
          enviado_at: desplazamientos.enviado_at,
          inicio_at: desplazamientos.inicio_at,
          llegada_at: desplazamientos.llegada_at,
          fin_at: desplazamientos.fin_at,
          incident_id: incidents.id,
          punto_venta: incidents.punto_venta,
          descripcion: incidents.descripcion,
          estado_ticket: incidents.estado,
          // Cada visita es un tramo: desde dónde salió y dónde llegó
          inicio_lat: desplazamientos.inicio_lat,
          inicio_lng: desplazamientos.inicio_lng,
          inicio_direccion: desplazamientos.inicio_direccion,
          sale_de_sede: desplazamientos.sale_de_sede,
          llegada_lat: desplazamientos.llegada_lat,
          llegada_lng: desplazamientos.llegada_lng,
          punto_lat: puntoUbicaciones.lat,
          punto_lng: puntoUbicaciones.lng,
        })
        .from(desplazamientos)
        .innerJoin(incidents, eq(incidents.id, desplazamientos.incident_id))
        .leftJoin(puntoUbicaciones, eq(puntoUbicaciones.user_id, incidents.user_id))
        .where(
          and(
            eq(desplazamientos.tecnico_id, tecnicoId),
            or(
              and(gte(desplazamientos.inicio_at, desde), lte(desplazamientos.inicio_at, hasta)),
              and(gte(desplazamientos.enviado_at, desde), lte(desplazamientos.enviado_at, hasta))
            )
          )
        )
        .orderBy(asc(desplazamientos.inicio_at)),
      obtenerSede(),
    ]);

    res.json({
      tecnico,
      sede,
      fecha,
      jornadas: jornadasDelDia,
      visitas: visitasDelDia,
      puntos: simplificarRuta(puntos),
      total_puntos: puntos.length,
    });
  } catch (error) {
    logger.error("Ruta del día error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo cargar el recorrido" });
  }
}
