import { useCallback, useEffect, useMemo, useState } from "react";
import { SeguimientoServicio } from "../servicios/SeguimientoServicio";
import { useJornada } from "./JornadaControlador";
import type { Visita } from "../modelos/Visita";

/** Controla la visita de un ticket: Iniciar ruta → Llegué al punto → Terminé */
export function useVisitaTicket(ticketId: string, alCambiar?: () => void) {
  const servicio = useMemo(() => new SeguimientoServicio(), []);
  const jornada = useJornada();
  const [visita, setVisita] = useState<Visita | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setVisita(await servicio.visitaDelTicket(ticketId));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCargando(false);
    }
  }, [servicio, ticketId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  /** Ejecuta un paso, muestra su error y vuelve a cargar la visita (y el ticket) */
  const paso = useCallback(
    async (hacer: () => Promise<unknown>): Promise<boolean> => {
      setOcupado(true);
      setError(null);
      try {
        await hacer();
        return true;
      } catch (err) {
        setError((err as Error).message);
        return false;
      } finally {
        await cargar();
        alCambiar?.();
        setOcupado(false);
      }
    },
    [cargar, alCambiar]
  );

  return {
    visita,
    cargando,
    ocupado,
    error,
    recargar: cargar,
    /** Toma dónde está el técnico y la dirección: así se sabe si el tramo sale de la sede o de otro lugar */
    iniciar: () =>
      paso(async () => {
        const aqui = await jornada.ubicacionAhora();
        const direccion = aqui ? await jornada.direccionDe(aqui) : null;
        await servicio.iniciarVisita(visita!.id, aqui ? { lat: aqui.lat, lng: aqui.lng, direccion } : null);
      }),
    /** Toma la ubicación de este momento para guardar dónde queda el punto */
    llegue: () =>
      paso(async () => {
        const aqui = await jornada.ubicacionAhora();
        await servicio.llegue(visita!.id, aqui);
      }),
    terminar: () => paso(() => servicio.terminarVisita(visita!.id)),
  };
}

/** Las visitas abiertas del técnico (para la lista "Mis visitas") */
export function useMisVisitas() {
  const servicio = useMemo(() => new SeguimientoServicio(), []);
  const [visitas, setVisitas] = useState<Visita[]>([]);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      setVisitas(await servicio.misVisitas());
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [servicio]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  return { visitas, error, recargar: cargar };
}
