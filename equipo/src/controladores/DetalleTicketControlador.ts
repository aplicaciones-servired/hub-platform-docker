import { useCallback, useEffect, useMemo, useState } from "react";
import { TicketsServicio } from "../servicios/TicketsServicio";
import { FotosServicio, type FotoLocal } from "../servicios/FotosServicio";
import type { EstadoTicket, Ticket } from "../modelos/Ticket";

/** Controla el detalle de un ticket y sus acciones (tomar, cambiar estado, resolver) */
export function useDetalleTicket(id: string, usuarioId: string) {
  const tickets = useMemo(() => new TicketsServicio(), []);
  const fotos = useMemo(() => new FotosServicio(), []);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setError(null);
    try {
      setTicket(await tickets.obtener(id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCargando(false);
    }
  }, [tickets, id]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  /** Ejecuta una acción, muestra su error y vuelve a cargar el ticket (para ver el estado real) */
  const accion = useCallback(
    async (hacer: () => Promise<unknown>): Promise<boolean> => {
      setOcupado(true);
      setError(null);
      try {
        await hacer();
        await cargar();
        return true;
      } catch (err) {
        setError((err as Error).message);
        await cargar();
        return false;
      } finally {
        setOcupado(false);
      }
    },
    [cargar]
  );

  return {
    ticket,
    cargando,
    ocupado,
    error,
    recargar: cargar,
    tomar: () => accion(() => tickets.tomar(id, usuarioId)),
    cambiarEstado: (estado: Exclude<EstadoTicket, "resuelto" | "abierto">) => accion(() => tickets.cambiarEstado(id, estado)),
    resolver: (solucion: string, fotosLocales: FotoLocal[]) =>
      accion(async () => {
        const llaves = await fotos.subir(fotosLocales);
        await tickets.resolver(id, solucion, llaves);
      }),
  };
}
