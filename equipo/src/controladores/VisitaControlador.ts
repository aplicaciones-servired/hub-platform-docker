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
        await jornada.recargar(); // el recorrido y "Llegué a la sede" dependen de cada paso
        alCambiar?.();
        setOcupado(false);
      }
    },
    [cargar, alCambiar, jornada]
  );

  return {
    visita,
    cargando,
    ocupado,
    error,
    recargar: cargar,
    /**
     * "Iniciar ruta" en este ticket: pide permiso de ubicación, toma dónde está y la dirección
     * (así se sabe si sale de la sede) y empieza el recorrido si es la primera ruta.
     */
    iniciar: () =>
      paso(async () => {
        if (!(await jornada.pedirPermiso())) throw new Error("Sin permiso de ubicación no se puede iniciar la ruta.");
        const aqui = await jornada.ubicacionAhora();
        const direccion = aqui ? await jornada.direccionDe(aqui) : null;
        await servicio.iniciarRutaTicket(ticketId, aqui ? { lat: aqui.lat, lng: aqui.lng, direccion } : null);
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
