"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { RefreshCw, MapPin, X, ArrowLeft, Home } from "lucide-react";
import { api } from "@/lib/api";
import {
  ETIQUETA_VISITA,
  estadoTecnico,
  haceCuanto,
  horaColombia,
  hoyColombia,
  lineaDeTiempo,
  ordenarTecnicos,
  tramosDelDia,
  type Coordenada,
  type RutaDelDia,
  type TecnicoMapa,
} from "@/lib/seguimiento";

// El mapa usa "window": se carga solo en el navegador
const MapaSeguimiento = dynamic(() => import("@/components/MapaSeguimiento"), {
  ssr: false,
  loading: () => <div className="h-full min-h-[520px] rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />,
});

/** Igual que TecniRuta: el mapa se actualiza solo cada 15 s */
const ACTUALIZAR_CADA_MS = 15_000;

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

  // Técnicos: al entrar y cada 15 s
  useEffect(() => {
    cargarTecnicos();
    const reloj = setInterval(cargarTecnicos, ACTUALIZAR_CADA_MS);
    return () => clearInterval(reloj);
  }, [cargarTecnicos]);

  // Recorrido: al elegir técnico o fecha; si es hoy, también cada 15 s
  useEffect(() => {
    cargarRuta();
    if (fecha !== hoyColombia()) return;
    const reloj = setInterval(cargarRuta, ACTUALIZAR_CADA_MS);
    return () => clearInterval(reloj);
  }, [cargarRuta, fecha]);

  // Para que "hace 20 s" se mueva solo
  useEffect(() => {
    const reloj = setInterval(() => setAhora(new Date()), 5000);
    return () => clearInterval(reloj);
  }, []);

  const cancelarVisita = async (visitaId: string, punto: string) => {
    if (!window.confirm(`¿Cancelar la ruta a ${punto}? El técnico ya no la verá en su app.`)) return;
    try {
      await api.post(`/seguimiento/visitas/${visitaId}/cancelar`);
      await Promise.all([cargarTecnicos(), cargarRuta()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cancelar la ruta");
    }
  };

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
  const enJornada = tecnicos.filter((t) => t.en_jornada).length;
  const eventos = ruta ? lineaDeTiempo(ruta) : [];
  const porIniciar = ruta ? ruta.visitas.filter((v) => !v.inicio_at && v.estado === "enviado") : [];

  return (
    <div className="flex h-[calc(100vh-120px)] min-h-[640px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[36px] font-bold text-[#25207E] dark:text-indigo-300 font-inter">Seguimiento de técnicos</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {enJornada} de {tecnicos.length} técnicos en jornada
            {actualizado ? ` · actualizado ${haceCuanto(actualizado, ahora)}` : ""}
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
                {ruta && (
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {tramosDelDia(ruta.visitas).length} ruta(s) · {ruta.total_puntos} ubicaciones
                  </p>
                )}
              </div>

              {/* Línea de tiempo del día: de la sede a la sede */}
              {!ruta ? (
                <p className="p-4 text-sm text-gray-500">Cargando…</p>
              ) : eventos.length === 0 ? (
                <p className="p-4 text-sm text-gray-500">Sin recorrido ese día.</p>
              ) : (
                <ol className="relative m-4 border-l-2 border-gray-200 dark:border-gray-700">
                  {eventos.map((e, i) => (
                    <li key={i} className="mb-4 ml-5">
                      <span
                        className="absolute -left-[13px] flex h-6 w-6 items-center justify-center rounded-full border-2 border-white dark:border-gray-900 text-[11px] font-bold text-white"
                        style={{ backgroundColor: e.color ?? "#25207E" }}
                      >
                        {e.numero ?? <Home size={12} />}
                      </span>
                      <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">{horaColombia(e.hora)}</p>
                      <p className={`text-sm ${e.tipo === "cancelada" ? "text-gray-400 line-through" : "text-gray-800 dark:text-gray-100"}`}>
                        {e.texto}
                      </p>
                    </li>
                  ))}
                </ol>
              )}

              {porIniciar.length > 0 && (
                <div className="border-t border-gray-100 dark:border-gray-800 p-4">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Por iniciar</p>
                  <ul className="space-y-1">
                    {porIniciar.map((v) => (
                      <li key={v.id} className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                        <MapPin size={14} className="shrink-0 text-indigo-500" />
                        <span className="min-w-0 flex-1 truncate">{v.punto_venta}</span>
                        <button
                          onClick={() => cancelarVisita(v.id, v.punto_venta)}
                          title="Cancelar ruta"
                          aria-label={`Cancelar ruta a ${v.punto_venta}`}
                          className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <X size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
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
                        <span className="block text-xs text-gray-400">Jornada desde las {horaColombia(t.jornada_inicio)}</span>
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
                          <button
                            onClick={() => cancelarVisita(v.id, v.punto_venta)}
                            title="Cancelar ruta"
                            aria-label={`Cancelar ruta a ${v.punto_venta}`}
                            className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <X size={14} />
                          </button>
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
            onSeleccionar={setSeleccionadoId}
            marcandoSede={marcandoSede}
            onMarcarSede={marcarSede}
          />
        </section>
      </div>
    </div>
  );
}
