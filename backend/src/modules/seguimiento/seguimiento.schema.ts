import { z } from "zod";

// Seguimiento de técnicos (TecniRuta): reglas de los datos que llegan del celular.

/** El celular sigue el GPS (un punto cada ~5 m) y las envía en paquetes cada 5 s.
 *  Si estuvo sin señal, puede mandar varias juntas: máximo 60 por envío. */
export const MAX_PUNTOS_POR_ENVIO = 60;

/** Un punto con más error que esto (en metros) hace "saltar" la línea del recorrido: se descarta.
 *  La app ya los filtra; aquí se repite por si llega de una versión anterior de la app. */
export const PRECISION_MAXIMA_M = 50;

export const puntoSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  precision_m: z.number().int().min(0).max(100000).optional(),
  /** Hacia dónde iba o miraba (0 a 359 grados). Opcional: las versiones anteriores de la app no lo envían. */
  rumbo: z.number().int().min(0).max(359).optional(),
  /** Hora en que el celular tomó la ubicación (ISO, ej. "2026-12-21T15:30:00.000Z") */
  tomada_at: z.string().datetime({ offset: true }),
});

export const ubicacionesSchema = z.object({
  puntos: z.array(puntoSchema).min(1).max(MAX_PUNTOS_POR_ENVIO),
});

export type PuntoUbicacion = z.infer<typeof puntoSchema>;

// ─────────────── Visitas (desplazamientos) ───────────────

/** "Enviar a desplazamiento": el ticket que se va a visitar */
export const enviarDesplazamientoSchema = z.object({
  incident_id: z.string().uuid(),
});

/** "Llegué al punto": la ubicación es opcional (si el GPS no respondió, igual se marca la llegada).
 *  `hora`: cuándo tocó el botón. Si no tenía señal, la app lo envía después y así queda la hora real. */
export const llegueSchema = z.object({
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  hora: z.string().datetime({ offset: true }).optional(),
});

/** "Iniciar ruta": dónde está el técnico al salir y la dirección (todo opcional: si el GPS falla, igual sale) */
export const iniciarVisitaSchema = z.object({
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  direccion: z.string().trim().max(300).optional(),
});

/** El técnico giró el celular: hacia dónde mira ahora (0 a 359 grados) */
export const rumboSchema = z.object({
  rumbo: z.number().int().min(0).max(359),
});

/** El coordinador ubica o mueve un punto de venta a mano */
export const moverPuntoSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** El administrador marca la sede en el mapa */
export const sedeSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** Ids en la dirección (/visitas/:id, /tickets/:incidentId): deben ser uuid, si no → 400 y no error 500 */
export const idParamSchema = z.object({ id: z.string().uuid() });
export const incidentIdParamSchema = z.object({ incidentId: z.string().uuid() });

// ─────────────── Mapa del coordinador ───────────────

/** ?fecha=AAAA-MM-DD del recorrido (sin fecha = hoy en Colombia) */
export const rutaQuerySchema = z.object({
  fecha: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Usa el formato AAAA-MM-DD")
    .optional(),
});
