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

/**
 * Agrega ubicaciones nuevas al paquete que espera envío.
 * Si no hay señal por mucho tiempo, guarda máximo `maximo` (las más nuevas) para no llenar el celular.
 */
export function agregarAlPaquete(paquete: PuntoGps[], nuevas: PuntoGps[], maximo = 600): PuntoGps[] {
  const todas = [...paquete, ...nuevas];
  return todas.length > maximo ? todas.slice(todas.length - maximo) : todas;
}
