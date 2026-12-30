import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { SeguimientoServicio, MAX_POR_ENVIO, type Jornada, type PuntoGps } from "../servicios/SeguimientoServicio";
import { ErrorApi } from "../servicios/ApiCliente";
import { GpsServicio, agregarAlPaquete, debeEnviarRumbo, esPrecisa, vale } from "../servicios/GpsServicio";

/**
 * El GPS se sigue de forma continua (un aviso cada ~5 m; en las esquinas se guarda aunque sea seguido).
 * Cada punto se envía apenas se toma (tiempo real: el panel lo ve en 1 a 3 s). Cada 5 s se reintenta
 * lo que haya quedado pendiente (por ejemplo, sin señal).
 * Si el celular está quieto, el GPS no avisa nada: el "latido" pide una ubicación cada 5 s
 * para que en el mapa no aparezca "sin señal" mientras está trabajando en un punto
 * (y para que el backend confirme dónde queda el punto cuando lleva 3 min ahí).
 * Al girar el celular quieto, se envía solo el rumbo (máximo 1 vez por segundo) para que el cono gire en vivo.
 */
const ENVIAR_CADA_MS = 5_000;
/** Tiempo real: cada punto se envía apenas se toma, pero sin pasar de un envío cada 1,5 s */
const ENVIO_MINIMO_MS = 1_500;
const LATIDO_CADA_MS = 5_000;
/** El rumbo de la brújula sale máximo una vez por segundo */
const RUMBO_CADA_MS = 1_000;
/** Si el GPS dio un punto en movimiento hace menos de esto, manda el rumbo del GPS (no la brújula) */
const EN_MOVIMIENTO_MS = 10_000;
/** El primer punto (al iniciar la ruta) se acepta con más error, para que aparezca de una vez en el mapa */
const PRECISION_PRIMER_PUNTO_M = 100;
const ETIQUETA_PANTALLA = "jornada";

interface EstadoJornada {
  /** El recorrido activo: empieza con el primer "Iniciar ruta" y termina en la sede */
  jornada: Jornada | null;
  /** Ticket de la ruta en la que va ahora (o null) */
  ticketEnCurso: string | null;
  /** Se habilita "Llegué a la sede" (ya resolvió un ticket y no va en otra ruta) */
  puedeRegresar: boolean;
  cargando: boolean;
  ocupado: boolean;
  error: string | null;
  /** Hora del último envío que llegó bien a la API */
  ultimoEnvio: Date | null;
  /** Ubicaciones guardadas en el celular esperando señal */
  pendientes: number;
  /** "Llegué al punto" marcados sin señal, por visita (hora en que tocó el botón). Se envían solos al volver la señal. */
  lleguesPendientes: Record<string, string>;
  /** Sube cada vez que se envía un "Llegué" pendiente, para que la pantalla del ticket se actualice */
  version: number;
  /** "Llegué al punto": lo envía, o lo deja guardado si no hay señal. Devuelve true si ya llegó a la API. */
  marcarLlegada: (visitaId: string, ubicacion: PuntoGps | null) => Promise<boolean>;
  /** Pide permiso de ubicación (antes de "Iniciar ruta"). true si lo dio. */
  pedirPermiso: () => Promise<boolean>;
  /** "Llegué a la sede" */
  terminar: () => Promise<boolean>;
  /** La ubicación de este momento (para "Llegué al punto") */
  ubicacionAhora: () => Promise<PuntoGps | null>;
  /** La dirección de un lugar (para "Iniciar ruta"), o null si no se pudo */
  direccionDe: (punto: { lat: number; lng: number }) => Promise<string | null>;
  recargar: () => Promise<void>;
}

const ContextoJornada = createContext<EstadoJornada | null>(null);

/**
 * Controla el recorrido del técnico en toda la app. En la sede no se rastrea.
 * Con el primer "Iniciar ruta" empieza: sigue el GPS, envía cada 5 s (casi en vivo para el coordinador)
 * y mantiene la pantalla encendida (en Expo Go el GPS solo funciona con la app abierta).
 * Sin señal no se pierde nada: las ubicaciones y los "Llegué al punto" se guardan y se envían al volver.
 * Termina con "Llegué a la sede", o solo cuando el celular entra a la sede después de resolver.
 */
export function ProveedorJornada({ children }: { children: ReactNode }) {
  const servicio = useMemo(() => new SeguimientoServicio(), []);
  const gps = useMemo(() => new GpsServicio(), []);
  const [jornada, setJornada] = useState<Jornada | null>(null);
  const [ticketEnCurso, setTicketEnCurso] = useState<string | null>(null);
  const [puedeRegresar, setPuedeRegresar] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ultimoEnvio, setUltimoEnvio] = useState<Date | null>(null);
  const [pendientes, setPendientes] = useState(0);
  const [lleguesPendientes, setLleguesPendientes] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(0);
  const paquete = useRef<PuntoGps[]>([]);
  const enviando = useRef(false);
  /** La ubicación más reciente que dio el GPS (para "Llegué al punto" sin esperar) y la anterior (para ver si dobló) */
  const ultimoPunto = useRef<PuntoGps | null>(null);
  const penultimoPunto = useRef<PuntoGps | null>(null);
  /** Hacia dónde apunta el celular según la brújula (para el cono del mapa cuando está quieto) */
  const brujula = useRef<number | null>(null);
  /** Los "Llegué" sin enviar: visita → ubicación y hora */
  const llegadas = useRef<Record<string, { ubicacion: PuntoGps | null; hora: string }>>({});

  const recargar = useCallback(async () => {
    try {
      const r = await servicio.miJornada();
      setJornada(r.jornada);
      setTicketEnCurso(r.visita_en_curso?.incident_id ?? null);
      setPuedeRegresar(r.puede_regresar);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCargando(false);
    }
  }, [servicio]);

  useEffect(() => {
    recargar();
  }, [recargar]);

  /** Envía los "Llegué" que quedaron sin señal. Los que la API ya no acepta (la visita cambió) se descartan. */
  const enviarLlegadas = useCallback(async () => {
    const ids = Object.keys(llegadas.current);
    if (ids.length === 0) return;
    let alguno = false;
    for (const id of ids) {
      const l = llegadas.current[id];
      try {
        await servicio.llegue(id, l.ubicacion, l.hora);
        delete llegadas.current[id];
        alguno = true;
      } catch (err) {
        if (err instanceof ErrorApi && err.estado === 0) break; // sigue sin señal: se reintenta después
        delete llegadas.current[id]; // la visita ya no está en ruta (la cancelaron o ya se marcó): no reintentar
        alguno = true;
      }
    }
    setLleguesPendientes(Object.fromEntries(Object.entries(llegadas.current).map(([id, l]) => [id, l.hora])));
    if (alguno) {
      await recargar();
      setVersion((v) => v + 1);
    }
  }, [servicio, recargar]);

  /** Envía lo que haya en el paquete, de a 60. Si falla (sin señal), lo deja para el siguiente intento. */
  const enviar = useCallback(async () => {
    if (enviando.current) return;
    enviando.current = true;
    try {
      await enviarLlegadas(); // primero los "Llegué" pendientes, para que los puntos queden en el tramo correcto
      while (paquete.current.length > 0) {
        const lote = paquete.current.slice(0, MAX_POR_ENVIO);
        const r = await servicio.enviarUbicaciones(lote);
        paquete.current = paquete.current.slice(lote.length);
        setUltimoEnvio(new Date());
        if (r.recorrido_cerrado) {
          // Entró a la sede después de resolver: el recorrido se cerró solo
          paquete.current = [];
          await recargar();
          break;
        }
      }
    } catch (err) {
      // El recorrido ya no existe (lo cerraron): dejar de rastrear. Sin señal: se reintenta después.
      if (err instanceof ErrorApi && err.estado === 409) {
        paquete.current = [];
        await recargar();
      }
    } finally {
      enviando.current = false;
      setPendientes(paquete.current.length);
    }
  }, [servicio, recargar, enviarLlegadas]);

  // Mientras el recorrido está activo: seguir el GPS, enviar cada 10 s y mantener la pantalla encendida.
  // Depende del id (no del objeto), para no reiniciar el rastreo cada vez que se recarga.
  const jornadaId = jornada?.id ?? null;
  useEffect(() => {
    if (!jornadaId) return;
    let activo = true;
    let dejarDeSeguir: (() => void) | null = null;
    let dejarBrujula: (() => void) | null = null;
    let ultimoEnvioRapido = 0;
    let envioProgramado: ReturnType<typeof setTimeout> | null = null;
    // Brújula en vivo: el último rumbo enviado, cuándo, y el envío pendiente cuando gira muy seguido
    let rumboEnviado: number | null = null;
    let rumboEnviadoAt = 0;
    let rumboProgramado: ReturnType<typeof setTimeout> | null = null;
    // Cuándo dio el GPS el último punto con rumbo propio (va andando): ahí manda el GPS, no la brújula
    let enMovimientoAt = 0;
    let tomando = false;
    const enviarRumbo = () => {
      rumboProgramado = null;
      const r = brujula.current;
      if (!activo || r == null || !debeEnviarRumbo(rumboEnviado, r)) return;
      if (Date.now() - enMovimientoAt < EN_MOVIMIENTO_MS) return; // andando, el cono sigue la dirección del GPS
      rumboEnviado = r;
      rumboEnviadoAt = Date.now();
      servicio.enviarRumbo(r).catch(() => undefined); // sin señal no importa: el siguiente giro lo corrige
    };
    const alGirar = (grados: number) => {
      brujula.current = grados;
      if (!debeEnviarRumbo(rumboEnviado, grados) || rumboProgramado) return;
      const espera = RUMBO_CADA_MS - (Date.now() - rumboEnviadoAt);
      // Sale ya, o en cuanto se cumpla el segundo (con el último valor: el final del giro siempre llega)
      if (espera <= 0) enviarRumbo();
      else rumboProgramado = setTimeout(enviarRumbo, espera);
    };
    const enviarPronto = () => {
      const espera = ENVIO_MINIMO_MS - (Date.now() - ultimoEnvioRapido);
      if (espera <= 0) {
        ultimoEnvioRapido = Date.now();
        enviar();
      } else if (!envioProgramado) {
        // Recién se envió: este punto sale en cuanto se cumpla el 1,5 s (no espera el reloj de 5 s)
        envioProgramado = setTimeout(() => {
          envioProgramado = null;
          if (!activo) return;
          ultimoEnvioRapido = Date.now();
          enviar();
        }, espera);
      }
    };
    activateKeepAwakeAsync(ETIQUETA_PANTALLA).catch(() => undefined);

    const guardar = (punto: PuntoGps, maximo?: number) => {
      if (!activo || !esPrecisa(punto, maximo)) return; // muy impreciso: haría saltar la línea
      if (!vale(ultimoPunto.current, penultimoPunto.current, punto)) return; // salto del GPS, repetido o muy seguido
      if (punto.rumbo != null) enMovimientoAt = Date.now();
      // Quieto, el GPS no sabe hacia dónde mira: se usa la brújula
      const conRumbo = punto.rumbo == null && brujula.current != null ? { ...punto, rumbo: brujula.current } : punto;
      penultimoPunto.current = ultimoPunto.current;
      ultimoPunto.current = conRumbo;
      paquete.current = agregarAlPaquete(paquete.current, [conRumbo]);
      setPendientes(paquete.current.length);
      enviarPronto();
    };

    gps
      .seguirBrujula(alGirar)
      .then((parar) => {
        if (activo) dejarBrujula = parar;
        else parar();
      })
      .catch(() => undefined);

    // 1) De una vez: la última ubicación que el celular ya conoce, y se envía sin esperar los 10 s
    gps
      .ultimaConocida()
      .then((p) => {
        if (p) guardar(p, PRECISION_PRIMER_PUNTO_M);
        return enviar();
      })
      .catch(() => undefined);

    // 2) Seguir el GPS mientras se mueve
    gps
      .seguir((p) => guardar(p))
      .then((parar) => {
        if (activo) dejarDeSeguir = parar;
        else parar();
      })
      .catch(() => undefined);

    // 3) Latido: si el GPS lleva 5 s sin avisar (quieto en un punto), pedir una ubicación.
    //    Una lectura puede tardar hasta 8 s: no se pide otra mientras la anterior no termine.
    const latido = setInterval(async () => {
      const u = ultimoPunto.current;
      if (tomando || (u && Date.now() - Date.parse(u.tomada_at) < LATIDO_CADA_MS)) return;
      tomando = true;
      try {
        const p = await gps.tomar();
        if (p) guardar(p);
      } finally {
        tomando = false;
      }
    }, LATIDO_CADA_MS);

    const relojEnviar = setInterval(enviar, ENVIAR_CADA_MS);
    return () => {
      activo = false;
      if (envioProgramado) clearTimeout(envioProgramado);
      if (rumboProgramado) clearTimeout(rumboProgramado);
      dejarDeSeguir?.();
      dejarBrujula?.();
      clearInterval(latido);
      clearInterval(relojEnviar);
      deactivateKeepAwake(ETIQUETA_PANTALLA);
      ultimoPunto.current = null;
      penultimoPunto.current = null;
      brujula.current = null;
    };
  }, [jornadaId, gps, enviar, servicio]);

  const pedirPermiso = useCallback(async (): Promise<boolean> => {
    const ok = await gps.pedirPermiso();
    if (!ok) setError("Para iniciar la ruta, permite que la app use tu ubicación (en Ajustes del celular).");
    return ok;
  }, [gps]);

  const terminar = useCallback(async (): Promise<boolean> => {
    setOcupado(true);
    setError(null);
    try {
      await enviar(); // lo último que quedó en el celular
      await servicio.terminarJornada();
      paquete.current = [];
      setPendientes(0);
      setJornada(null);
      setPuedeRegresar(false);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setOcupado(false);
    }
  }, [enviar, servicio]);

  /**
   * La ubicación de este momento, lo más rápido posible:
   * la del GPS si tiene menos de 30 s, si no la última que conoce el celular (1 min),
   * si no una lectura nueva (máximo 8 s) y, como último recurso, la conocida de los últimos 5 min.
   */
  const ubicacionAhora = useCallback(async (): Promise<PuntoGps | null> => {
    const u = ultimoPunto.current;
    if (u && Date.now() - Date.parse(u.tomada_at) < 30_000) return u;
    return (await gps.ultimaConocida(60_000)) ?? (await gps.tomar()) ?? (await gps.ultimaConocida(5 * 60_000));
  }, [gps]);

  const marcarLlegada = useCallback(
    async (visitaId: string, ubicacion: PuntoGps | null): Promise<boolean> => {
      const hora = new Date().toISOString(); // la hora en que tocó el botón, aunque se envíe después
      try {
        await servicio.llegue(visitaId, ubicacion, hora);
        return true;
      } catch (err) {
        if (!(err instanceof ErrorApi) || err.estado !== 0) throw err; // un error de verdad: se muestra
        // Sin señal: se guarda con su hora y ubicación y se envía solo cuando vuelva la señal
        llegadas.current[visitaId] = { ubicacion, hora };
        setLleguesPendientes((antes) => ({ ...antes, [visitaId]: hora }));
        return false;
      }
    },
    [servicio]
  );
  const direccionDe = useCallback((punto: { lat: number; lng: number }) => gps.direccion(punto), [gps]);

  const valor = useMemo(
    () => ({
      jornada,
      ticketEnCurso,
      puedeRegresar,
      cargando,
      ocupado,
      error,
      ultimoEnvio,
      pendientes,
      lleguesPendientes,
      version,
      marcarLlegada,
      pedirPermiso,
      terminar,
      ubicacionAhora,
      direccionDe,
      recargar,
    }),
    [jornada, ticketEnCurso, puedeRegresar, cargando, ocupado, error, ultimoEnvio, pendientes, lleguesPendientes, version, marcarLlegada, pedirPermiso, terminar, ubicacionAhora, direccionDe, recargar]
  );
  return <ContextoJornada.Provider value={valor}>{children}</ContextoJornada.Provider>;
}

export function useJornada(): EstadoJornada {
  const ctx = useContext(ContextoJornada);
  if (!ctx) throw new Error("useJornada debe usarse dentro de ProveedorJornada");
  return ctx;
}
