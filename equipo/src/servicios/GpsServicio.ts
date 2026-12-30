import { Platform } from "react-native";
import * as Location from "expo-location";
import type { PuntoGps } from "./SeguimientoServicio";

/** Un punto con más error que esto (en metros) hace "saltar" la línea del mapa: no se guarda en el recorrido */
export const PRECISION_MAXIMA_M = 50;

/** Si el GPS no responde en este tiempo, se deja de esperar (antes se podía quedar pegado) */
const ESPERA_MAXIMA_MS = 8_000;

/** Más rápido que esto (120 km/h) es un error del GPS ("salto"), no un movimiento real */
export const VELOCIDAD_MAXIMA_MS = 120 / 3.6;

/** Convierte lo que entrega expo-location a un punto para la API */
function aPunto(p: Location.LocationObject): PuntoGps {
  // El rumbo del GPS solo sirve si se está moviendo (quieto el celular lo da como -1 o cualquier valor)
  const seMueve = (p.coords.speed ?? 0) > 0.7;
  const rumbo = p.coords.heading;
  return {
    lat: p.coords.latitude,
    lng: p.coords.longitude,
    precision_m: p.coords.accuracy != null ? Math.round(p.coords.accuracy) : undefined,
    rumbo: seMueve && rumbo != null && rumbo >= 0 ? Math.round(rumbo) % 360 : undefined,
    tomada_at: new Date(p.timestamp).toISOString(),
  };
}

/** Distancia en metros entre dos puntos (fórmula del haversine) */
export function distanciaM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Rumbo en grados para ir de `a` a `b` (0 = norte) */
export function rumboEntre(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (g: number) => (g * Math.PI) / 180;
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Diferencia entre dos rumbos (0 a 180 grados) */
export function giro(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** Cuánto tiene que girar el celular (en grados) para avisarle al panel */
export const GIRO_MINIMO_AVISO = 15;

/** ¿Vale la pena enviar este rumbo de la brújula? Si es el primero o giró 15° o más desde el último enviado. */
export function debeEnviarRumbo(ultimoEnviado: number | null, nuevo: number): boolean {
  return ultimoEnviado == null || giro(ultimoEnviado, nuevo) >= GIRO_MINIMO_AVISO;
}

/**
 * ¿Vale la pena guardar este punto en el recorrido?
 * - No, si implica moverse a más de 120 km/h desde el anterior (salto del GPS).
 * - Si pasaron menos de 3 s, solo si dobló (giro de 25° o más): así las esquinas quedan marcadas
 *   sin llenar el celular de puntos cuando va rápido (en moto el GPS avisa cada 5 m).
 */
export function vale(anterior: PuntoGps | null, penultimo: PuntoGps | null, nuevo: PuntoGps): boolean {
  if (!anterior) return true;
  const segundos = (Date.parse(nuevo.tomada_at) - Date.parse(anterior.tomada_at)) / 1000;
  if (segundos <= 0) return false; // repetido o viejo
  const metros = distanciaM(anterior, nuevo);
  if (metros / segundos > VELOCIDAD_MAXIMA_MS) return false;
  if (segundos >= 3) return true;
  if (!penultimo || metros < 3) return false;
  return giro(rumboEntre(penultimo, anterior), rumboEntre(anterior, nuevo)) >= 25;
}

/** ¿El punto es suficientemente preciso para el recorrido? (sin dato de precisión se acepta) */
export function esPrecisa(p: Pick<PuntoGps, "precision_m">, maximo = PRECISION_MAXIMA_M): boolean {
  return p.precision_m == null || p.precision_m <= maximo;
}

/** Espera una promesa como máximo `ms`; si tarda más, devuelve null */
function conLimite<T>(promesa: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolver) => {
    const reloj = setTimeout(() => resolver(null), ms);
    promesa
      .then((v) => resolver(v))
      .catch(() => resolver(null))
      .finally(() => clearTimeout(reloj));
  });
}

/**
 * El GPS del celular (expo-location).
 * Para el recorrido se SIGUE el GPS (watchPositionAsync): el celular avisa cada vez que se mueve (cada ~5 m),
 * en vez de pedirle una ubicación nueva desde cero cada 10 s (eso tardaba, fallaba y dejaba huecos).
 * Funciona igual en Android, iPhone y el navegador.
 */
export class GpsServicio {
  /** Pide permiso de ubicación. Devuelve true si el técnico lo dio. */
  async pedirPermiso(): Promise<boolean> {
    const actual = await Location.getForegroundPermissionsAsync();
    if (actual.granted) return true;
    const respuesta = await Location.requestForegroundPermissionsAsync();
    return respuesta.granted;
  }

  /** La dirección de un lugar, usando el servicio de mapas del celular (gratis). null si no se pudo. */
  async direccion(punto: { lat: number; lng: number }): Promise<string | null> {
    try {
      const [d] = await Location.reverseGeocodeAsync({ latitude: punto.lat, longitude: punto.lng });
      return formatearDireccion(d);
    } catch {
      return null; // En el navegador o sin internet no siempre funciona: se guarda solo la ubicación
    }
  }

  /**
   * Empieza a seguir el GPS: llama a `alRecibir` con cada ubicación nueva
   * (cada ~10 s o cada ~15 m, lo que pase primero). Devuelve la función para dejar de seguirlo.
   */
  async seguir(alRecibir: (punto: PuntoGps) => void): Promise<() => void> {
    const suscripcion = await Location.watchPositionAsync(
      // Máxima precisión y un aviso cada 5 m (o cada 5 s): así las esquinas quedan marcadas en la línea
      { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 5_000, distanceInterval: 5 },
      (p) => alRecibir(aPunto(p))
    );
    return () => suscripcion.remove();
  }

  /**
   * La brújula del celular: hacia dónde apunta el teléfono (para el "cono" del mapa cuando está quieto).
   * En el navegador no hay brújula: no hace nada. Devuelve la función para dejar de seguirla.
   */
  async seguirBrujula(alCambiar: (grados: number) => void): Promise<() => void> {
    if (Platform.OS === "web") return () => undefined;
    try {
      const suscripcion = await Location.watchHeadingAsync((h) => {
        const grados = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
        if (grados >= 0) alCambiar(Math.round(grados) % 360);
      });
      return () => suscripcion.remove();
    } catch {
      return () => undefined; // celular sin brújula
    }
  }

  /** La última ubicación que el celular ya conoce (instantánea), si no tiene más de `maxEdadMs`. null si no hay. */
  async ultimaConocida(maxEdadMs = 60_000): Promise<PuntoGps | null> {
    const p = await conLimite(Location.getLastKnownPositionAsync({ maxAge: maxEdadMs }), 2_000);
    return p ? aPunto(p) : null;
  }

  /** Toma la ubicación de este momento. Espera máximo 8 s; si el GPS no responde, devuelve null. */
  async tomar(): Promise<PuntoGps | null> {
    const p = await conLimite(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), ESPERA_MAXIMA_MS);
    return p ? aPunto(p) : null;
  }
}

/** Partes de una dirección, como las entrega el celular */
export interface PartesDireccion {
  street?: string | null;
  streetNumber?: string | null;
  name?: string | null;
  district?: string | null;
  city?: string | null;
  subregion?: string | null;
}

/** Arma una dirección corta y legible: "Calle 10 # 5-20, San Antonio, Cali" (o null si no hay datos) */
export function formatearDireccion(d: PartesDireccion | null | undefined): string | null {
  if (!d) return null;
  const calle = [d.street, d.streetNumber].filter(Boolean).join(" ").trim() || d.name?.trim() || "";
  const partes = [calle, d.district, d.city ?? d.subregion].map((x) => (x ?? "").trim()).filter(Boolean);
  // Sin repetir (a veces el barrio y la ciudad vienen iguales)
  const unicas = partes.filter((x, i) => partes.indexOf(x) === i);
  const texto = unicas.join(", ").slice(0, 300);
  return texto || null;
}

/**
 * Agrega ubicaciones nuevas al paquete que espera envío.
 * Si no hay señal por mucho tiempo, guarda máximo `maximo` (las más nuevas) para no llenar el celular.
 */
export function agregarAlPaquete(paquete: PuntoGps[], nuevas: PuntoGps[], maximo = 1200): PuntoGps[] {
  const todas = [...paquete, ...nuevas];
  return todas.length > maximo ? todas.slice(todas.length - maximo) : todas;
}
