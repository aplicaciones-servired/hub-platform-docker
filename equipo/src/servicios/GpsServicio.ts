import * as Location from "expo-location";
import type { PuntoGps } from "./SeguimientoServicio";

/**
 * El GPS del celular (expo-location).
 * Se pide la ubicación con un reloj (cada 10 s) en lugar de "observar" el GPS,
 * porque así funciona igual en Android, iPhone y en el navegador.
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

  /** Toma la ubicación de este momento (o null si el GPS no respondió) */
  async tomar(): Promise<PuntoGps | null> {
    try {
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      return {
        lat: p.coords.latitude,
        lng: p.coords.longitude,
        precision_m: p.coords.accuracy != null ? Math.round(p.coords.accuracy) : undefined,
        tomada_at: new Date(p.timestamp).toISOString(),
      };
    } catch {
      return null;
    }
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
export function agregarAlPaquete(paquete: PuntoGps[], nuevas: PuntoGps[], maximo = 600): PuntoGps[] {
  const todas = [...paquete, ...nuevas];
  return todas.length > maximo ? todas.slice(todas.length - maximo) : todas;
}
