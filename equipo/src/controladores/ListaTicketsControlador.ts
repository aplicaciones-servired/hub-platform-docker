import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TicketsServicio, type Bandeja } from "../servicios/TicketsServicio";
import type { EstadoTicket, Ticket } from "../modelos/Ticket";

/** Controla la lista de tickets: pestaña, filtro por estado, búsqueda, recarga y "cargar más" */
export function useListaTickets() {
  const servicio = useMemo(() => new TicketsServicio(), []);
  const [bandeja, setBandeja] = useState<Bandeja>("mios");
  const [estado, setEstado] = useState<EstadoTicket | undefined>(undefined);
  const [buscar, setBuscar] = useState("");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [pagina, setPagina] = useState(1);
  const [totalPaginas, setTotalPaginas] = useState(1);
  const [cargando, setCargando] = useState(true);
  const [recargando, setRecargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const consulta = useRef(0); // evita que una respuesta vieja pise a una nueva

  const cargar = useCallback(
    async (paginaPedida: number, modo: "inicial" | "recarga" | "mas") => {
      const id = ++consulta.current;
      if (modo === "inicial") setCargando(true);
      if (modo === "recarga") setRecargando(true);
      setError(null);
      try {
        const r = await servicio.listar(bandeja, { estado, buscar, pagina: paginaPedida });
        if (id !== consulta.current) return;
        setTickets((previos) => (modo === "mas" ? [...previos, ...r.tickets] : r.tickets));
        setPagina(r.pagina);
        setTotalPaginas(r.totalPaginas);
      } catch (err) {
        if (id === consulta.current) setError((err as Error).message);
      } finally {
        if (id === consulta.current) {
          setCargando(false);
          setRecargando(false);
        }
      }
    },
    [servicio, bandeja, estado, buscar]
  );

  // Al cambiar de pestaña, filtro o búsqueda se vuelve a la página 1 (la búsqueda espera a que dejes de escribir)
  useEffect(() => {
    const espera = setTimeout(() => cargar(1, "inicial"), buscar ? 400 : 0);
    return () => clearTimeout(espera);
  }, [cargar, buscar]);

  const cambiarBandeja = useCallback((b: Bandeja) => {
    setBandeja(b);
    setEstado(undefined);
  }, []);

  return {
    bandeja,
    cambiarBandeja,
    estado,
    setEstado,
    buscar,
    setBuscar,
    tickets,
    cargando,
    recargando,
    error,
    hayMas: pagina < totalPaginas,
    recargar: () => cargar(1, "recarga"),
    cargarMas: () => {
      if (pagina < totalPaginas && !cargando) cargar(pagina + 1, "mas");
    },
  };
}
