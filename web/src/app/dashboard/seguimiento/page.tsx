"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { RefreshCw, MapPin, X } from "lucide-react";
import { api } from "@/lib/api";
import {
  ETIQUETA_VISITA,
  estadoTecnico,
  haceCuanto,
  horaColombia,
  hoyColombia,
  ordenarTecnicos,
  type RutaDelDia,
  type TecnicoMapa,
} from "@/lib/seguimiento";

// El mapa usa "window": se carga solo en el navegador
const MapaSeguimiento = dynamic(() => import("@/components/MapaSeguimiento"), {
  ssr: false,
  loading: () => <div className="h-full min-h-[480px] rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />,
});

/** Igual que TecniRuta: el mapa se actualiza solo cada 15 s */
const ACTUALIZAR_CADA_MS = 15_000;

export default function SeguimientoPage() {
  const [tecnicos, setTecnicos] = useState<TecnicoMapa[]>([]);
  const [actualizado, setActualizado] = useState<Date | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seleccionadoId, setSeleccionadoId] = useState<string | null>(null);
  const [fecha, setFecha] = useState(hoyColombia());
  const [ruta, setRuta] = useState<RutaDelDia | null>(null);
  const [ahora, setAhora] = useState(new Date());

  const cargarTecnicos = useCallback(async () => {
    try {
      const r = await api.get<{ tecnicos: TecnicoMapa[] }>("/seguimiento/tecnicos");
      setTecnicos(ordenarTecnicos(r.tecnicos));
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
    if (!window.confirm(`¿Cancelar la visita a ${punto}? El técnico ya no la verá en su app.`)) return;
    try {
      await api.post(`/seguimiento/visitas/${visitaId}/cancelar`);
      await Promise.all([cargarTecnicos(), cargarRuta()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cancelar la visita");
    }
  };

  const seleccionado = tecnicos.find((t) => t.id === seleccionadoId) ?? null;
  const enJornada = tecnicos.filter((t) => t.en_jornada).length;

  return (
    <div className="flex h-[calc(100vh-120px)] min-h-[600px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[36px] font-bold text-[#25207E] dark:text-indigo-300 font-inter">Seguimiento de técnicos</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {enJornada} de {tecnicos.length} técnicos en jornada
            {actualizado ? ` · actualizado ${haceCuanto(actualizado, ahora)}` : ""}
          </p>
        </div>
        <button
          onClick={cargarTecnicos}
          className="flex items-center gap-2 h-10 px-4 bg-[#25207E] rounded-lg text-[13px] font-semibold font-inter text-white"
        >
          <RefreshCw size={16} strokeWidth={2.5} />
          Refrescar
        </button>
      </div>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 p-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="flex min-h-0 flex-1 gap-4">
        {/* Lista de técnicos */}
        <aside className="w-80 shrink-0 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
          {cargando ? (
            <p className="p-4 text-sm text-gray-500">Cargando técnicos…</p>
          ) : tecnicos.length === 0 ? (
            <p className="p-4 text-sm text-gray-500">No hay técnicos activos.</p>
          ) : (
            tecnicos.map((t) => {
              const estado = estadoTecnico(t, ahora);
              const elegido = t.id === seleccionadoId;
              return (
                <div
                  key={t.id}
                  className={`border-b border-gray-100 dark:border-gray-800 ${elegido ? "bg-[#EEEDF8] dark:bg-indigo-950/40" : ""}`}
                >
                  <button
                    onClick={() => setSeleccionadoId(elegido ? null : t.id)}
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
                            title="Cancelar visita"
                            aria-label={`Cancelar visita a ${v.punto_venta}`}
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

        {/* Mapa y recorrido del técnico elegido */}
        <section className="flex min-w-0 flex-1 flex-col gap-3">
          {seleccionado && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-2.5">
              <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">Recorrido de {seleccionado.nombre}</span>
              <input
                type="date"
                value={fecha}
                max={hoyColombia()}
                onChange={(e) => setFecha(e.target.value || hoyColombia())}
                className="h-9 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 text-sm dark:text-gray-100"
                aria-label="Fecha del recorrido"
              />
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {ruta
                  ? ruta.total_puntos === 0
                    ? "Sin recorrido ese día"
                    : `${ruta.total_puntos} ubicaciones · ${ruta.visitas.length} visita(s)`
                  : "Cargando…"}
              </span>
              <button
                onClick={() => setSeleccionadoId(null)}
                className="ml-auto text-xs font-medium text-[#25207E] dark:text-indigo-300 hover:underline"
              >
                Ver todos
              </button>
            </div>
          )}
          <div className="min-h-0 flex-1">
            <MapaSeguimiento tecnicos={tecnicos} seleccionadoId={seleccionadoId} ruta={ruta} onSeleccionar={setSeleccionadoId} />
          </div>
        </section>
      </div>
    </div>
  );
}
