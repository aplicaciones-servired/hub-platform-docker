"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { RefreshCw, MapPin, ArrowLeft, Home } from "lucide-react";
import { api } from "@/lib/api";
import {
  ETIQUETA_VISITA,
  estadoTecnico,
  formatoDuracion,
  haceCuanto,
  horaColombia,
  hoyColombia,
  lineaDeTiempo,
  ordenarTecnicos,
  totalesDelDia,
  tramosDelDia,
  codigoTicket,
  recorridosPorTicket,
  recorridoPorDefecto,
  type Coordenada,
  type RutaDelDia,
  type TecnicoMapa,
} from "@/lib/seguimiento";

// El mapa usa "window": se carga solo en el navegador
const MapaSeguimiento = dynamic(() => import("@/components/MapaSeguimiento"), {
  ssr: false,
  loading: () => <div className="h-full min-h-[520px] rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />,
});

/**
 * Tiempo real: el servidor avisa al instante (Server-Sent Events) y el panel solo vuelve a pedir lo que cambió.
 * Por si la conexión en vivo se cae, igual se actualiza solo: cada 15 s si está en vivo, cada 3 s si no.
 */
const RESPALDO_EN_VIVO_MS = 15_000;
const RESPALDO_SIN_VIVO_MS = 3_000;

/** Un aviso del servidor (lo que manda /api/seguimiento/eventos) */
interface AvisoSeguimiento {
  tipo: "ubicacion" | "visita" | "recorrido";
  tecnico_id: string | null;
  punto?: { lat: number; lng: number; rumbo?: number | null; tomada_at: string };
}

export default function SeguimientoPage() {
  const [tecnicos, setTecnicos] = useState<TecnicoMapa[]>([]);
  const [sede, setSede] = useState<Coordenada | null>(null);
  const [actualizado, setActualizado] = useState<Date | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seleccionadoId, setSeleccionadoId] = useState<string | null>(null);
  const [fecha, setFecha] = useState(hoyColombia());
  const [ruta, setRuta] = useState<RutaDelDia | null>(null);
  const [ahora, setAhora] = useState(new Date());
  const [marcandoSede, setMarcandoSede] = useState(false);
  /** El ticket cuyo recorrido se ve en el mapa: null = el que va ahora (o el último), "todo" = todo el día */
  const [tramoElegido, setTramoElegido] = useState<string | null>(null);
  /** ¿Está conectado el tiempo real? */
  const [enVivo, setEnVivo] = useState(false);

  const cargarTecnicos = useCallback(async () => {
    try {
      const r = await api.get<{ tecnicos: TecnicoMapa[]; sede: Coordenada | null }>("/seguimiento/tecnicos");
      setTecnicos(ordenarTecnicos(r.tecnicos));
      setSede(r.sede);
      setActualizado(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el mapa");
    } finally {
      setCargando(false);
    }
  }, []);

  const cargarRuta = useCallback(async () => {
    if (!seleccionadoId) {
      setRuta(null);
      return;
    }
    try {
      setRuta(await api.get<RutaDelDia>(`/seguimiento/tecnicos/${seleccionadoId}/ruta?fecha=${fecha}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el recorrido");
    }
  }, [seleccionadoId, fecha]);

  // Respaldo: aunque el tiempo real se caiga, el mapa se sigue actualizando solo
  const respaldoMs = enVivo ? RESPALDO_EN_VIVO_MS : RESPALDO_SIN_VIVO_MS;
  useEffect(() => {
    cargarTecnicos();
    const reloj = setInterval(cargarTecnicos, respaldoMs);
    return () => clearInterval(reloj);
  }, [cargarTecnicos, respaldoMs]);

  useEffect(() => {
    cargarRuta();
    if (fecha !== hoyColombia()) return;
    const reloj = setInterval(cargarRuta, respaldoMs);
    return () => clearInterval(reloj);
  }, [cargarRuta, fecha, respaldoMs]);

  // Al cambiar de técnico o de día, volver a mostrar el ticket que va ahora
  useEffect(() => setTramoElegido(null), [seleccionadoId, fecha]);

  // Tiempo real: el servidor avisa cuando un técnico se mueve o cambia de paso
  const alAviso = useRef<(a: AvisoSeguimiento) => void>(() => undefined);
  const recargaPendiente = useRef<ReturnType<typeof setTimeout> | null>(null);
  alAviso.current = (a: AvisoSeguimiento) => {
    // El círculo se mueve de una vez con la ubicación que trae el aviso
    if (a.tipo === "ubicacion" && a.punto && a.tecnico_id) {
      const p = a.punto;
      setTecnicos((lista) =>
        lista.map((t) =>
          t.id === a.tecnico_id
            ? {
                ...t,
                conectado: true,
                ultima_ubicacion: { lat: p.lat, lng: p.lng, rumbo: p.rumbo ?? null, tomada_at: p.tomada_at, precision_m: t.ultima_ubicacion?.precision_m ?? null },
              }
            : t
        )
      );
      setActualizado(new Date());
    }
    // Lo demás (pasos, la línea) se vuelve a pedir, juntando los avisos seguidos en una sola recarga
    if (recargaPendiente.current) return;
    recargaPendiente.current = setTimeout(() => {
      recargaPendiente.current = null;
      if (a.tipo !== "ubicacion") cargarTecnicos();
      if (!a.tecnico_id || a.tecnico_id === seleccionadoId) cargarRuta();
    }, a.tipo === "ubicacion" ? 1_000 : 300);
  };
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    // ?scope=admin: el navegador no deja mandar la cabecera X-Auth-Scope en un EventSource
    const fuente = new EventSource("/api/seguimiento/eventos?scope=admin");
    fuente.onopen = () => setEnVivo(true);
    fuente.onerror = () => setEnVivo(false); // el navegador se reconecta solo
    fuente.onmessage = (m) => {
      try {
        alAviso.current(JSON.parse(m.data) as AvisoSeguimiento);
      } catch {
        /* aviso incompleto: se ignora */
      }
    };
    return () => {
      fuente.close();
      if (recargaPendiente.current) clearTimeout(recargaPendiente.current);
    };
  }, []);

  // Para que "hace 20 s" se mueva solo
  useEffect(() => {
    const reloj = setInterval(() => setAhora(new Date()), 5000);
    return () => clearInterval(reloj);
  }, []);

  const marcarSede = useCallback(async (punto: Coordenada) => {
    setMarcandoSede(false);
    if (!window.confirm("¿La sede queda en el punto que tocaste?")) return;
    try {
      await api.put("/seguimiento/sede", punto);
      setSede(punto);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la sede");
    }
  }, []);

  const seleccionado = tecnicos.find((t) => t.id === seleccionadoId) ?? null;
  const enRuta = tecnicos.filter((t) => t.en_jornada).length;
  const eventos = ruta ? lineaDeTiempo(ruta) : [];
  const totales = ruta ? totalesDelDia(ruta, ahora) : null;
  // El día agrupado por ticket, y cuál se ve en el mapa
  const recorridos = useMemo(() => (ruta ? recorridosPorTicket(ruta, ahora) : []), [ruta, ahora]);
  const verTodo = tramoElegido === "todo";
  const recorridoVisto = verTodo
    ? null
    : (recorridos.find((r) => r.visita.id === tramoElegido) ?? recorridoPorDefecto(recorridos));

  return (
    <div className="flex h-[calc(100vh-120px)] min-h-[640px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[36px] font-bold text-[#25207E] dark:text-indigo-300 font-inter">Seguimiento de técnicos</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {enRuta} de {tecnicos.length} técnicos en ruta
            {actualizado ? ` · actualizado ${haceCuanto(actualizado, ahora)}` : ""}
            <span className={`ml-2 inline-flex items-center gap-1 text-xs font-semibold ${enVivo ? "text-green-600 dark:text-green-400" : "text-gray-400"}`}>
              <span className={`h-2 w-2 rounded-full ${enVivo ? "bg-green-500 animate-pulse" : "bg-gray-400"}`} />
              {enVivo ? "En vivo" : "Reconectando…"}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setMarcandoSede((m) => !m)}
            className={`flex items-center gap-2 h-10 px-4 rounded-lg text-[13px] font-semibold font-inter border ${
              marcandoSede
                ? "border-[#25207E] bg-[#EEEDF8] text-[#25207E] dark:bg-indigo-950/40 dark:text-indigo-200"
                : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200"
            }`}
          >
            <Home size={16} />
            {sede ? "Cambiar la sede" : "Marcar la sede"}
          </button>
          <button
            onClick={cargarTecnicos}
            className="flex items-center gap-2 h-10 px-4 bg-[#25207E] rounded-lg text-[13px] font-semibold font-inter text-white"
          >
            <RefreshCw size={16} strokeWidth={2.5} />
            Refrescar
          </button>
        </div>
      </div>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 p-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      {marcandoSede && (
        <p className="rounded-lg border border-[#25207E]/30 bg-[#EEEDF8] dark:bg-indigo-950/40 p-3 text-sm text-[#25207E] dark:text-indigo-200">
          Toca en el mapa el lugar donde queda la sede. Para salir sin cambiarla, vuelve a tocar “{sede ? "Cambiar la sede" : "Marcar la sede"}”.
        </p>
      )}
      {!sede && !marcandoSede && !cargando && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 p-3 text-sm text-amber-800 dark:text-amber-200">
          Aún no está marcada la sede. Márcala para que cada ruta diga si salió desde la sede.
        </p>
      )}

      <div className="flex min-h-0 flex-1 gap-4">
        {/* Izquierda: la lista de técnicos, o la línea de tiempo del técnico elegido */}
        <aside className="w-80 shrink-0 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
          {seleccionado ? (
            <div>
              <div className="sticky top-0 z-10 space-y-2 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
                <button
                  onClick={() => setSeleccionadoId(null)}
                  className="flex items-center gap-1 text-xs font-medium text-[#25207E] dark:text-indigo-300 hover:underline"
                >
                  <ArrowLeft size={14} />
                  Todos los técnicos
                </button>
                <p className="text-base font-bold text-gray-900 dark:text-gray-100">{seleccionado.nombre}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">{estadoTecnico(seleccionado, ahora).texto}</p>
                <input
                  type="date"
                  value={fecha}
                  max={hoyColombia()}
                  onChange={(e) => setFecha(e.target.value || hoyColombia())}
                  className="h-9 w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 text-sm dark:text-gray-100"
                  aria-label="Fecha del recorrido"
                />
                {ruta && totales && (
                  <>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {tramosDelDia(ruta.visitas).length} ruta(s) · {ruta.total_puntos} ubicaciones
                    </p>
                    {/* Totales del día */}
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {[
                        { etiqueta: "Recorrido", valor: totales.recorrido },
                        { etiqueta: "En camino", valor: totales.enCamino },
                        { etiqueta: "Resolviendo", valor: totales.resolviendo },
                      ].map((x) => (
                        <div key={x.etiqueta} className="rounded-lg bg-gray-50 dark:bg-gray-800 px-2 py-1.5 text-center">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{x.etiqueta}</p>
                          <p className="text-xs font-bold text-gray-900 dark:text-gray-100">
                            {x.valor > 0 ? formatoDuracion(x.valor) : "—"}
                          </p>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* El día por ticket: cada tarjeta es un recorrido; el mapa muestra el elegido */}
              {!ruta ? (
                <p className="p-4 text-sm text-gray-500">Cargando…</p>
              ) : eventos.length === 0 ? (
                <p className="p-4 text-sm text-gray-500">Sin recorrido ese día.</p>
              ) : (
                <div className="space-y-3 p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Recorridos por ticket</p>
                    <button
                      onClick={() => setTramoElegido(verTodo ? null : "todo")}
                      className="text-xs font-semibold text-[#25207E] dark:text-indigo-300 hover:underline"
                    >
                      {verTodo ? "Ver por ticket" : "Ver todo el día"}
                    </button>
                  </div>
                  {recorridos.map((r) => {
                    const elegido = !verTodo && recorridoVisto?.visita.id === r.visita.id;
                    return (
                      <button
                        key={r.visita.id}
                        onClick={() => setTramoElegido(r.visita.id)}
                        aria-pressed={elegido}
                        className={`w-full rounded-xl border p-3 text-left transition ${
                          elegido
                            ? "bg-white dark:bg-gray-800 shadow-sm"
                            : "border-gray-200 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-900 hover:bg-white dark:hover:bg-gray-800"
                        }`}
                        style={elegido ? { borderColor: r.color, boxShadow: `0 0 0 1px ${r.color}` } : undefined}
                      >
                        <div className="flex items-start gap-2">
                          <span
                            className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                            style={{ backgroundColor: r.color }}
                          >
                            {r.numero}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-gray-900 dark:text-gray-100">{codigoTicket(r.visita.incident_id)}</p>
                            <p className="truncate text-xs text-gray-500 dark:text-gray-400">{r.visita.punto_venta}</p>
                          </div>
                          {r.actual ? (
                            <span className="shrink-0 rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-bold text-green-700 dark:bg-green-900/40 dark:text-green-300">
                              AHORA
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                              {ETIQUETA_VISITA[r.visita.estado] ?? r.visita.estado}
                            </span>
                          )}
                        </div>
                        <ol className="mt-2 space-y-1.5 border-l-2 pl-3" style={{ borderColor: `${r.color}55` }}>
                          {r.eventos.map((e, i) => (
                            <li key={i} className="text-xs">
                              <span className="font-semibold text-gray-500 dark:text-gray-400">{horaColombia(e.hora)}</span>{" "}
                              <span className={e.tipo === "cancelada" ? "text-gray-400 line-through" : "text-gray-800 dark:text-gray-100"}>
                                {e.texto}
                              </span>
                            </li>
                          ))}
                        </ol>
                        <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">
                          En camino {r.enCamino > 0 ? formatoDuracion(r.enCamino) : "—"}
                          {r.resolviendo != null ? ` · Resolviendo ${formatoDuracion(r.resolviendo)}` : ""}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

            </div>
          ) : cargando ? (
            <p className="p-4 text-sm text-gray-500">Cargando técnicos…</p>
          ) : tecnicos.length === 0 ? (
            <p className="p-4 text-sm text-gray-500">No hay técnicos activos.</p>
          ) : (
            tecnicos.map((t) => {
              const estado = estadoTecnico(t, ahora);
              return (
                <div key={t.id} className="border-b border-gray-100 dark:border-gray-800">
                  <button
                    onClick={() => setSeleccionadoId(t.id)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: estado.color }} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{t.nombre}</span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400">{estado.texto}</span>
                      {t.jornada_inicio && (
                        <span className="block text-xs text-gray-400">En ruta desde las {horaColombia(t.jornada_inicio)}</span>
                      )}
                    </span>
                  </button>
                  {t.visitas.length > 0 && (
                    <ul className="space-y-1 px-4 pb-3 pl-10">
                      {t.visitas.map((v) => (
                        <li key={v.id} className="flex items-start gap-2 text-xs">
                          <MapPin size={13} className="mt-0.5 shrink-0 text-orange-600" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-gray-800 dark:text-gray-200">{v.punto_venta}</span>
                            <span className="text-gray-500 dark:text-gray-400">{ETIQUETA_VISITA[v.estado]}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })
          )}
        </aside>

        {/* Mapa */}
        <section className="min-w-0 flex-1">
          <MapaSeguimiento
            tecnicos={tecnicos}
            sede={sede}
            seleccionadoId={seleccionadoId}
            ruta={ruta}
            recorrido={recorridoVisto}
            onSeleccionar={setSeleccionadoId}
            marcandoSede={marcandoSede}
            onMarcarSede={marcarSede}
          />
        </section>
      </div>
    </div>
  );
}
