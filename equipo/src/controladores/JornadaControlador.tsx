import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { SeguimientoServicio, MAX_POR_ENVIO, type Jornada, type PuntoGps } from "../servicios/SeguimientoServicio";
import { GpsServicio, agregarAlPaquete } from "../servicios/GpsServicio";

/** Cada cuánto se toma la ubicación y cada cuánto se envía el paquete (igual que TecniRuta, en paquetes) */
const TOMAR_CADA_MS = 10_000;
const ENVIAR_CADA_MS = 30_000;
const ETIQUETA_PANTALLA = "jornada";

interface EstadoJornada {
  jornada: Jornada | null;
  cargando: boolean;
  ocupado: boolean;
  error: string | null;
  /** Hora del último envío que llegó bien a la API */
  ultimoEnvio: Date | null;
  /** Ubicaciones guardadas en el celular esperando señal */
  pendientes: number;
  iniciar: () => Promise<boolean>;
  terminar: () => Promise<boolean>;
  /** La ubicación de este momento (para "Llegué al punto") */
  ubicacionAhora: () => Promise<PuntoGps | null>;
  /** La dirección de un lugar (para "Iniciar ruta"), o null si no se pudo */
  direccionDe: (punto: { lat: number; lng: number }) => Promise<string | null>;
  recargar: () => Promise<void>;
}

const ContextoJornada = createContext<EstadoJornada | null>(null);

/**
 * Controla la jornada del técnico en toda la app:
 * mientras está iniciada, toma la ubicación cada 10 s, la envía cada 30 s
 * y mantiene la pantalla encendida (en Expo Go el GPS solo funciona con la app abierta).
 */
export function ProveedorJornada({ children }: { children: ReactNode }) {
  const servicio = useMemo(() => new SeguimientoServicio(), []);
  const gps = useMemo(() => new GpsServicio(), []);
  const [jornada, setJornada] = useState<Jornada | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ultimoEnvio, setUltimoEnvio] = useState<Date | null>(null);
  const [pendientes, setPendientes] = useState(0);
  const paquete = useRef<PuntoGps[]>([]);
  const enviando = useRef(false);

  const recargar = useCallback(async () => {
    try {
      setJornada(await servicio.miJornada());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCargando(false);
    }
  }, [servicio]);

  useEffect(() => {
    recargar();
  }, [recargar]);

  /** Envía lo que haya en el paquete, de a 60. Si falla (sin señal), lo deja para el siguiente intento. */
  const enviar = useCallback(async () => {
    if (enviando.current || paquete.current.length === 0) return;
    enviando.current = true;
    try {
      while (paquete.current.length > 0) {
        const lote = paquete.current.slice(0, MAX_POR_ENVIO);
        await servicio.enviarUbicaciones(lote);
        paquete.current = paquete.current.slice(lote.length);
        setUltimoEnvio(new Date());
      }
    } catch {
      // Sin señal: se reintenta en el próximo envío
    } finally {
      enviando.current = false;
      setPendientes(paquete.current.length);
    }
  }, [servicio]);

  // Mientras la jornada está iniciada: tomar ubicación cada 10 s, enviar cada 30 s y pantalla encendida
  useEffect(() => {
    if (!jornada) return;
    let activo = true;
    activateKeepAwakeAsync(ETIQUETA_PANTALLA).catch(() => undefined);

    const tomar = async () => {
      const punto = await gps.tomar();
      if (!activo || !punto) return;
      paquete.current = agregarAlPaquete(paquete.current, [punto]);
      setPendientes(paquete.current.length);
    };

    tomar().then(enviar);
    const relojTomar = setInterval(tomar, TOMAR_CADA_MS);
    const relojEnviar = setInterval(enviar, ENVIAR_CADA_MS);
    return () => {
      activo = false;
      clearInterval(relojTomar);
      clearInterval(relojEnviar);
      deactivateKeepAwake(ETIQUETA_PANTALLA);
    };
  }, [jornada, gps, enviar]);

  const iniciar = useCallback(async (): Promise<boolean> => {
    setOcupado(true);
    setError(null);
    try {
      if (!(await gps.pedirPermiso())) {
        setError("Para iniciar la jornada, permite que la app use tu ubicación (en Ajustes del celular).");
        return false;
      }
      setJornada(await servicio.iniciarJornada());
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setOcupado(false);
    }
  }, [gps, servicio]);

  const terminar = useCallback(async (): Promise<boolean> => {
    setOcupado(true);
    setError(null);
    try {
      await enviar(); // lo último que quedó en el celular
      await servicio.terminarJornada();
      paquete.current = [];
      setPendientes(0);
      setJornada(null);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setOcupado(false);
    }
  }, [enviar, servicio]);

  const ubicacionAhora = useCallback(() => gps.tomar(), [gps]);
  const direccionDe = useCallback((punto: { lat: number; lng: number }) => gps.direccion(punto), [gps]);

  const valor = useMemo(
    () => ({ jornada, cargando, ocupado, error, ultimoEnvio, pendientes, iniciar, terminar, ubicacionAhora, direccionDe, recargar }),
    [jornada, cargando, ocupado, error, ultimoEnvio, pendientes, iniciar, terminar, ubicacionAhora, direccionDe, recargar]
  );
  return <ContextoJornada.Provider value={valor}>{children}</ContextoJornada.Provider>;
}

export function useJornada(): EstadoJornada {
  const ctx = useContext(ContextoJornada);
  if (!ctx) throw new Error("useJornada debe usarse dentro de ProveedorJornada");
  return ctx;
}
