import { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db } from "../../db";
import { companySettings } from "../../db/schema";
import { logger } from "../../lib/logger";
import { distanciaMetros } from "./geo";

// Seguimiento de técnicos: la SEDE (hay una sola). El administrador la marca una vez en el mapa.
// Se guarda en company_settings, junto con los datos de la empresa.

/** A esta distancia o menos de la sede, se considera que el técnico "sale de la sede" */
export const RADIO_SEDE_M = 150;

export type Coordenada = { lat: number; lng: number };

// Ojo: no se usa la columna "key" de company_settings, porque en algunas bases no existe
// (ninguna migración la crea). Se trabaja con la primera (y única) fila de la tabla.

/** La fila de configuración de la empresa (o undefined si todavía no hay) */
async function filaConfiguracion() {
  const [fila] = await db
    .select({ id: companySettings.id, lat: companySettings.sede_lat, lng: companySettings.sede_lng })
    .from(companySettings)
    .limit(1);
  return fila;
}

/** Dónde queda la sede, o null si todavía no la han marcado */
export async function obtenerSede(): Promise<Coordenada | null> {
  const fila = await filaConfiguracion();
  return fila && fila.lat != null && fila.lng != null ? { lat: fila.lat, lng: fila.lng } : null;
}

/** ¿Este punto está en la sede? null = no se sabe (falta la sede o la ubicación) */
export function estaEnLaSede(punto: Coordenada | null, sede: Coordenada | null): boolean | null {
  if (!punto || !sede) return null;
  return distanciaMetros(punto, sede) <= RADIO_SEDE_M;
}

/** GET /api/seguimiento/sede */
export async function verSede(_req: Request, res: Response): Promise<void> {
  try {
    res.json({ sede: await obtenerSede() });
  } catch (error) {
    logger.error("Ver sede error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo consultar la sede" });
  }
}

/** PUT /api/seguimiento/sede  { lat, lng }: el administrador marca la sede en el mapa */
export async function guardarSede(req: Request, res: Response): Promise<void> {
  const { lat, lng } = req.body as Coordenada;
  try {
    const fila = await filaConfiguracion();
    if (fila) {
      await db
        .update(companySettings)
        .set({ sede_lat: lat, sede_lng: lng, updated_at: new Date() })
        .where(eq(companySettings.id, fila.id));
    } else {
      await db.insert(companySettings).values({ sede_lat: lat, sede_lng: lng });
    }
    res.json({ sede: { lat, lng } });
  } catch (error) {
    logger.error("Guardar sede error", { error: (error as Error).message });
    res.status(500).json({ error: "No se pudo guardar la sede" });
  }
}
