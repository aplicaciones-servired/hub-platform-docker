"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { PlusCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import TicketSummaryCards from "@/components/TicketSummaryCards";
import TicketFilters from "@/components/TicketFilters";
import TicketTable from "@/components/TicketTable";
import TicketDetailModal from "@/components/TicketDetailModal";
import ResolveTicketModal from "@/components/ResolveTicketModal";
import CreateTicketModal from "@/components/CreateTicketModal";
import Pagination from "@/components/Pagination";
import Modal from "@/components/Modal";
import { useModal } from "@/hooks/useModal";
import { useToast } from "@/contexts/ToastContext";
import { api } from "@/lib/api";
import { obtenerTicketsExportacion } from "@/lib/exportar";
import { logger } from "@/lib/logger";
import { formatDateShort, formatDescription, getDateRange, isAdminRole, hasFullAccess, ESTADO_LABELS } from "@/lib/utils";
import { getCategoriaLabel } from "@/lib/categorias";
import { responsableDe } from "@/lib/responsable";
import type { Incident } from "@hub/shared/types/incident";

type IncidentItem = Incident;

export default function TicketsPage() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const isTechnicianQueue = searchParams.get("view") === "technicians";
  const isFullAdmin = hasFullAccess(user);
  const isAdmin = isAdminRole(user?.rol) || isFullAdmin;
  const esSoloDesarrollador = user?.rol === "desarrollador" && !isFullAdmin;
  const enVistaDesarrollo = user?.rol === "desarrollador" && (esSoloDesarrollador || isTechnicianQueue);
  const [soloSueltos, setSoloSueltos] = useState(false);
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [technicians, setTechnicians] = useState<{ id: string; nombre: string; documento: string }[]>([]);
  const [techniciansLoading, setTechniciansLoading] = useState(false);
  const [techniciansError, setTechniciansError] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [estadoFilter, setEstadoFilter] = useState("Todos");
  const [grupoFilter, setGrupoFilter] = useState("Todos");
  const [tipoFilter, setTipoFilter] = useState("Todos");
  const [asignadoFilter, setAsignadoFilter] = useState("Todos");
  // Filtro "Desarrollador" (solo el admin)
  const [desarrolladorFilter, setDesarrolladorFilter] = useState("Todos");
  const [desarrolladores, setDesarrolladores] = useState<{ id: string; nombre: string }[]>([]);
  // Si el detalle se abrió desde Acciones, la flecha "volver" reabre las Acciones de ese ticket
  const [detalleDesdeAcciones, setDetalleDesdeAcciones] = useState(false);
  const [reabrirAccionesDe, setReabrirAccionesDe] = useState<string | null>(null);
  // Tickets y Mis Tickets empiezan en "Todo el historial": el total real, que no sube ni baja
  // solo con el paso de los días (con "Últimos 30 días" los tickets viejos iban saliendo de la cuenta)
  const [dateFilter, setDateFilter] = useState("all");
  useEffect(() => {
    setDateFilter("all");
  }, [isTechnicianQueue]);
  const [selectedIncident, setSelectedIncident] = useState<IncidentItem | null>(null);
  const [resolvingTicket, setResolvingTicket] = useState<string | null>(null);
  const [stats, setStats] = useState({ abiertos: 0, pendientes: 0, enProceso: 0, resueltos: 0 });
  const [showCreateModal, setShowCreateModal] = useState(false);
  const { modal, showAlert, closeModal } = useModal();
  const { showToast } = useToast();

  const LIMIT = 10;

  // Búsqueda con debounce contra el servidor: al cambiar, vuelve a la página 1
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setDebouncedSearch(searchTerm);
    }, 350);
    return () => clearTimeout(t);
  }, [searchTerm]);

  // Mark unread tickets as seen when viewing the page
  useEffect(() => {
    if (!isAdmin) return;
    api.patch("/incidents/mark-seen").catch((err) => logger.error("Error marking incidents as seen", { error: (err as Error).message }));
  }, [isAdmin]);

  useEffect(() => {
    // Admin y técnico para asignar; el desarrollador para elegir a quién devolver
    if (!isAdmin && user?.rol !== "desarrollador") {
      setTechnicians([]);
      return;
    }
    setTechniciansLoading(true);
    setTechniciansError(false);
    api.get<{ id: string; nombre: string; documento: string }[]>("/incidents/technicians")
      .then(setTechnicians)
      .catch((err) => {
        logger.error("Error fetching technicians", { error: err instanceof Error ? err.message : err });
        setTechniciansError(true);
      })
      .finally(() => setTechniciansLoading(false));
  }, [isAdmin, user?.rol]);

  // Filtros activos en la pantalla. Los usan la tabla y el Excel,
  // así el Excel trae exactamente lo que se ve (en todas las páginas).
  const filtrosActuales = useCallback((): Record<string, string | undefined> => {
    const range = getDateRange(dateFilter);
    return {
      // El desarrollador ve todos los que pasaron por el área (no solo los actuales)
      assignedOnly: isTechnicianQueue && user?.rol !== "desarrollador" ? "true" : undefined,
      soloDesarrollo: isFullAdmin && enVistaDesarrollo ? "true" : undefined,
      sueltos: enVistaDesarrollo && soloSueltos ? "true" : undefined,
      search: debouncedSearch || undefined,
      estado: estadoFilter !== "Todos" ? estadoFilter : undefined,
      // Un tipo exacto manda sobre el grupo completo
      categoria: tipoFilter !== "Todos" ? tipoFilter : undefined,
      grupo: tipoFilter === "Todos" && grupoFilter !== "Todos" ? grupoFilter : undefined,
      // "Ruta" no es un técnico: va como su propio filtro (ruta=true)
      asignado: !isTechnicianQueue && asignadoFilter !== "Todos" && asignadoFilter !== "ruta" ? asignadoFilter : undefined,
      ruta: !isTechnicianQueue && asignadoFilter === "ruta" ? "true" : undefined,
      desarrollador: isFullAdmin && !enVistaDesarrollo && desarrolladorFilter !== "Todos" ? desarrolladorFilter : undefined,
      start: range.start || undefined,
      end: range.end || undefined,
    };
  }, [debouncedSearch, estadoFilter, grupoFilter, tipoFilter, asignadoFilter, desarrolladorFilter, dateFilter, isTechnicianQueue, isFullAdmin, enVistaDesarrollo, soloSueltos, user?.rol]);

  // Lista de desarrolladores para el filtro (solo el admin)
  useEffect(() => {
    if (!isFullAdmin) return;
    api
      .get<{ id: string; nombre: string }[]>("/incidents/desarrolladores")
      .then(setDesarrolladores)
      .catch(() => setDesarrolladores([]));
  }, [isFullAdmin]);

  const fetchTickets = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", String(LIMIT));
    for (const [clave, valor] of Object.entries(filtrosActuales())) {
      if (valor) params.set(clave, valor);
    }

    api
      .get<{ items: IncidentItem[]; total: number }>(
        `/incidents?${params.toString()}`
      )
      .then((data) => {
        setIncidents(data.items);
        setTotal(data.total);
      })
      .catch((err) =>
        logger.error("Error fetching tickets", { error: err instanceof Error ? err.message : err })
      )
      .finally(() => setLoading(false));
  }, [page, filtrosActuales]);

  const fetchStats = useCallback(() => {
    if (!isAdmin) {
      setStats({ abiertos: 0, pendientes: 0, enProceso: 0, resueltos: 0 });
      return;
    }
    const range = getDateRange(dateFilter);
    const params = new URLSearchParams();
    if (range.start) params.set("start", range.start);
    if (range.end) params.set("end", range.end);

    api
      .get<{ abiertos: number; pendientes: number; enProceso: number; resueltos: number }>(
        `/dashboard/kpis?${params.toString()}`
      )
      .then((data) => {
        setStats({
          abiertos: data.abiertos,
          pendientes: data.pendientes,
          enProceso: data.enProceso,
          resueltos: data.resueltos,
        });
      })
      .catch((err) =>
        logger.error("Error fetching stats", { error: err instanceof Error ? err.message : err })
      );
  }, [dateFilter, isAdmin]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const handleStatusChange = useCallback(
    async (ticketId: string, newStatus: string, comentario?: string) => {
      try {
        const updated = await api.patch<IncidentItem>(
          `/incidents/${ticketId}`,
          { 
            estado: newStatus,
            comentario: comentario
          }
        );
        setIncidents((prev) =>
          (Array.isArray(prev) ? prev : []).map((inc) => (inc.id === ticketId ? updated : inc))
        );
        showToast("Estado actualizado correctamente");
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        logger.error("Status change error", { error: msg });
        fetchTickets();
        showAlert(
          "No se pudo cambiar el estado",
          msg || "Revisa el estado actual del ticket e intenta de nuevo.",
          "error"
        );
      }
    },
    [showAlert, fetchTickets, showToast, technicians]
  );

  const handleViewDetail = useCallback(
    async (ticketId: string, desdeAcciones = false) => {
      try {
        const incident = await api.get<IncidentItem>(
          `/incidents/${ticketId}`
        );
        setDetalleDesdeAcciones(desdeAcciones);
        setSelectedIncident(incident);
      } catch (err) {
        logger.error("Detail error", { error: err instanceof Error ? err.message : err });
        showAlert("Error", "No se pudo cargar el detalle del ticket.", "error");
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showAlert]
  );

  const handleResolve = useCallback(
    (ticketId: string) => {
      setResolvingTicket(ticketId);
    },
    []
  );

  const handleResolved = useCallback(
    (ticketId: string) => {
      fetchTickets();
      fetchStats();
      showToast("Ticket resuelto");
    },
    [fetchTickets, fetchStats, showToast]
  );

  const handleReabrir = useCallback(
    async (ticketId: string) => {
      try {
        await api.post(`/incidents/${ticketId}/reabrir`, {});
        showToast("Ticket reabierto");
        fetchTickets();
        fetchStats();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        showAlert("No se pudo reabrir el ticket", msg || "Intenta de nuevo.", "error");
      }
    },
    [fetchTickets, fetchStats, showToast, showAlert]
  );

  // Área de Desarrollo: tomar un ticket "Sin asignar" o soltarlo para que otro lo tome
  const handleTomar = useCallback(
    async (ticketId: string) => {
      try {
        await api.post(`/incidents/${ticketId}/tomar`, {});
        showToast("Tomaste el ticket");
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        showAlert("No se pudo tomar el ticket", msg || "Intenta de nuevo.", "error");
      }
      fetchTickets();
    },
    [fetchTickets, showToast, showAlert]
  );

  const handleSoltar = useCallback(
    async (ticketId: string) => {
      try {
        await api.post(`/incidents/${ticketId}/soltar`, {});
        showToast("El ticket quedó sin asignar");
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        showAlert("No se pudo soltar el ticket", msg || "Intenta de nuevo.", "error");
      }
      fetchTickets();
    },
    [fetchTickets, showToast, showAlert]
  );

  const handleDevolver = useCallback(
    async (ticketId: string, motivo: string, tecnicoId: string) => {
      try {
        await api.post(`/incidents/${ticketId}/devolver`, { motivo, tecnico_id: tecnicoId });
        showToast("Ticket devuelto");
        fetchTickets();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        showAlert("No se pudo devolver el ticket", msg || "Intenta de nuevo.", "error");
      }
    },
    [fetchTickets, showToast, showAlert]
  );

  const handleSendToDesarrollo = useCallback(
    async (ticketId: string, motivo: string) => {
      try {
        await api.post(`/incidents/${ticketId}/desarrollo`, { motivo });
        showToast("Ticket enviado al Área de Desarrollo");
        fetchTickets();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        showAlert("No se pudo enviar al Área de Desarrollo", msg || "Intenta de nuevo.", "error");
      }
    },
    [fetchTickets, showToast, showAlert]
  );

  // Seguimiento de técnicos: "Resolver en ruta" (la API revisa que tenga técnico y no tenga otra visita abierta)
  const handleEnviarDesplazamiento = useCallback(
    async (ticketId: string) => {
      try {
        await api.post("/seguimiento/desplazamientos", { incident_id: ticketId });
        showToast("Ticket en ruta. El técnico lo verá en su app para ir al punto.");
        fetchTickets();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        showAlert("No se pudo enviar a ruta", msg || "Intenta de nuevo.", "error");
      }
    },
    [showToast, showAlert, fetchTickets]
  );

  const handleAssignAgent = useCallback(
    async (ticketId: string, technicianId: string | null) => {
      try {
        const updated = await api.patch<IncidentItem>(
          `/incidents/${ticketId}`,
          { tecnico_id: technicianId }
        );
        setIncidents((prev) =>
          (Array.isArray(prev) ? prev : []).map((inc) => (inc.id === ticketId ? updated : inc))
        );
        const technicianName = technicians.find((technician) => technician.id === technicianId)?.nombre;
        showToast(technicianName ? `Ticket asignado a ${technicianName}` : "Asignación de técnico quitada");
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        logger.error("Assign agent error", { error: msg });
        fetchTickets();
        showAlert(
          "No se pudo asignar el técnico",
          msg || "El ticket puede haber cambiado. Se recargó la tabla.",
          "error"
        );
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showAlert, fetchTickets, showToast]
  );

  const handleExport = useCallback(async () => {
    const range = getDateRange(dateFilter); // para el nombre del archivo
    let items: IncidentItem[] = [];
    try {
      // Los mismos filtros de la tabla: estado, tipo o grupo, asignado, búsqueda y fecha
      items = await obtenerTicketsExportacion<IncidentItem>(filtrosActuales());
    } catch (err) {
      logger.error("Export incidents error", { error: (err as Error).message });
      return;
    }

    const fmtDate = (d: string) =>
      new Date(d).toLocaleDateString("es-CO", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Tickets");

    ws.columns = [
      { header: "Código del punto", key: "doc", width: 16 },
      { header: "Nombre", key: "nombre", width: 22 },
      { header: "Teléfono", key: "tel", width: 14 },
      { header: "Punto de Venta", key: "pv", width: 22 },
      { header: "Estado", key: "est", width: 14 },
      { header: "TI / Desarrollo", key: "tecnico", width: 28 },
      { header: "Descripción de la falla", key: "desc", width: 50 },
      { header: "Solución del problema", key: "sol", width: 50 },
      { header: "Seguimiento", key: "seg", width: 50 },
      { header: "Creado", key: "creado", width: 20 },
      { header: "Actualizado", key: "act", width: 20 },
    ];

    const h = ws.getRow(1);
    h.font = { bold: true, color: { argb: "FFFFFFFF" } };
    h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF25207E" } };

    items.forEach((inc, i) => {
      const row = ws.getRow(2 + i);
      row.getCell(1).value = inc.documento;
      row.getCell(2).value = inc.nombre;
      row.getCell(3).value = inc.telefono;
      row.getCell(4).value = inc.punto_venta;
      row.getCell(5).value = ESTADO_LABELS[inc.estado] || inc.estado;
      // Técnico, o el desarrollador que tomó el caso marcado "(Desarrollo)"
      row.getCell(6).value = responsableDe(inc);
      row.getCell(7).value = inc.descripcion;
      row.getCell(8).value = inc.solucion || "";
      row.getCell(9).value = (inc as any).comments ? (inc as any).comments.map((c: any) => c.texto).join(" | ") : "";
      row.getCell(10).value = fmtDate(inc.created_at);
      row.getCell(11).value = fmtDate(inc.updated_at);
    });

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tickets_hub${range.start || range.end ? `_${range.start}_${range.end}` : ""}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exportación lista: ${items.length} tickets`);
  }, [filtrosActuales, dateFilter, showToast]);

  const mappedTickets = useMemo(
    () => {
      const safe = Array.isArray(incidents) ? incidents : [];
      return safe.map((inc) => ({
        id: inc.id,
        asunto: formatDescription(inc.descripcion),
        categoria: inc.punto_venta,
        tipo: getCategoriaLabel(inc.categoria),
        solicitante: inc.reportante_nombre || inc.nombre,
       estado:
          inc.estado === "abierto"
            ? "Abierto"
            : inc.estado === "pendiente"
            ? "Pendiente"
            : inc.estado === "en_proceso"
              ? "En Proceso"
              : "Resuelto",
        createdAt: formatDateShort(inc.created_at),
        fechaCierre: inc.fecha_cierre ? formatDateShort(inc.fecha_cierre) : null,
        agente: inc.agente,
        tecnico_id: inc.tecnico_id,
        enAreaDesarrollo: inc.en_area_desarrollo,
        devueltoDesarrollo: inc.devuelto_desarrollo,
        atendidoPor: inc.atendido_por_nombre ?? null,
        tomadoPorMi: !!user?.id && inc.atendido_por_id === user.id,
        tecnicoEnvioId: inc.tecnico_envio_id ?? null,
        rutaEstado: inc.ruta_estado ?? null,
        canChangeStatus: isFullAdmin || (user?.rol === "tecnico" && inc.tecnico_id === user.id),
        // Reabrir: el admin, o quien lo resolvió
        canReopen: isFullAdmin || (!!user?.id && inc.cerrado_por === user.id),
      }));
    },
    [incidents, user, isFullAdmin]
  );

  const totalPages = Math.max(1, Math.ceil(total / LIMIT));

  return (
    <div className="bg-[#F7F8FC] dark:bg-gray-950 min-h-[calc(100vh-72px)] p-8">
      {/* Page Header */}
      <div className="flex items-start justify-between mb-7">
        <div>
          <h1 className="text-[42px] font-bold text-gray-900 dark:text-white font-inter leading-tight">
            {enVistaDesarrollo ? "Tickets de Desarrollo" : isTechnicianQueue ? "Mis Tickets" : "Gestión de Tickets"}
          </h1>
          <p className="mt-1.5 text-sm text-[#6B7280] dark:text-gray-400 font-inter max-w-[650px]">
            {enVistaDesarrollo
              ? "Tickets enviados al Área de Desarrollo. Cualquier desarrollador puede atenderlos; el primero que escribe queda como \"Atendido por\"."
              : isTechnicianQueue
              ? isAdmin
                ? "Consulte todos los tickets y revise el técnico asignado a cada uno."
                : "Consulta y gestiona los tickets que te han sido asignados."
              : "Administre las solicitudes de soporte, supervise el progreso del equipo y mantenga altos estándares de resolución para sus clientes externos e internos."}
          </p>
        </div>

        {isAdmin && <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 h-11 px-[18px] bg-[#25207E] border-none rounded-[10px] cursor-pointer font-inter text-[13px] font-semibold text-white"
        >
          <PlusCircle size={18} strokeWidth={2} />
          Abrir Nuevo Ticket
        </button>}
      </div>

      {/* Summary Cards */}
      {isAdmin && !enVistaDesarrollo && (
        <TicketSummaryCards
          total={total}
          abiertos={stats.abiertos}
          pendientes={stats.pendientes}
          enProceso={stats.enProceso}
          resueltos={stats.resueltos}
          loading={loading}
        />
      )}

      {/* Filter Bar */}
      <TicketFilters
        searchTerm={searchTerm}
        estadoFilter={estadoFilter}
        grupoFilter={grupoFilter}
        tipoFilter={tipoFilter}
        dateFilter={dateFilter}
        onSearchChange={(v) => {
          setSearchTerm(v);
          setPage(1);
        }}
        onEstadoChange={(v) => {
          setEstadoFilter(v);
          setPage(1);
        }}
        onGrupoChange={(v) => {
          setGrupoFilter(v);
          setTipoFilter("Todos"); // al cambiar de grupo, el problema vuelve a "Todos"
          setPage(1);
        }}
        onTipoChange={(v) => {
          setTipoFilter(v);
          setPage(1);
        }}

        onDateChange={setDateFilter}
        asignadoFilter={asignadoFilter}
        tecnicos={technicians}
        onAsignadoChange={
          isAdmin && !isTechnicianQueue
            ? (v) => {
                setAsignadoFilter(v);
                setPage(1);
              }
            : undefined
        }
        desarrolladorFilter={desarrolladorFilter}
        desarrolladores={desarrolladores}
        onDesarrolladorChange={
          isFullAdmin && !enVistaDesarrollo
            ? (v) => {
                setDesarrolladorFilter(v);
                setPage(1);
              }
            : undefined
        }
        onExport={isAdmin ? handleExport : undefined}
      />

              {enVistaDesarrollo && (
        <label className="mb-4 inline-flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200 cursor-pointer">
          <input
            type="checkbox"
            checked={soloSueltos}
            onChange={(e) => {
              setSoloSueltos(e.target.checked);
              setPage(1);
            }}
            className="w-4 h-4"
          />
          Ver solo los sueltos (ningún desarrollador los ha tomado)
        </label>
      )}

      {/* Table */}
      <TicketTable
        tickets={mappedTickets}
        onStatusChange={handleStatusChange}
        onViewDetail={handleViewDetail}
        onAssignAgent={handleAssignAgent}
        onResolve={handleResolve}
        onSendToDesarrollo={isAdmin && !enVistaDesarrollo ? handleSendToDesarrollo : undefined}
                modoDesarrollo={enVistaDesarrollo}
        onDevolver={enVistaDesarrollo ? handleDevolver : undefined}
        onReabrir={handleReabrir}
        reabrirAccionesDe={reabrirAccionesDe}
        onAccionesReabiertas={() => setReabrirAccionesDe(null)}
        onTomar={enVistaDesarrollo ? handleTomar : undefined}
        // Soltar: el desarrollador que lo tiene, o el admin para quitárselo
        onSoltar={enVistaDesarrollo || isFullAdmin ? handleSoltar : undefined}
        onEnviarDesplazamiento={isFullAdmin && !enVistaDesarrollo ? handleEnviarDesplazamiento : undefined}
        technicians={technicians}
        canAssign={isAdmin && !enVistaDesarrollo}
        techniciansLoading={techniciansLoading}
        techniciansError={techniciansError}
      />

      <Pagination
        page={page}
        totalPages={totalPages}
        total={total}
        from={(page - 1) * LIMIT + 1}
        to={Math.min(page * LIMIT, total)}
        itemLabel="tickets"
        onPageChange={setPage}
      />
      {selectedIncident && (
        <TicketDetailModal
          incident={selectedIncident}
          onClose={() => {
            setSelectedIncident(null);
            fetchTickets();
          }}
          // Flecha "Volver a Acciones": solo si el detalle se abrió desde Acciones
          onBack={
            detalleDesdeAcciones
              ? () => {
                  setReabrirAccionesDe(selectedIncident.id);
                  setSelectedIncident(null);
                  fetchTickets();
                }
              : undefined
          }
        />
      )}

      {resolvingTicket && (
        <ResolveTicketModal
          ticketId={resolvingTicket}
          ticketLabel={(() => {
            const match = mappedTickets.find((t) => t.id === resolvingTicket);
            return match ? `${match.asunto}` : resolvingTicket;
          })()}
          onClose={() => setResolvingTicket(null)}
          onResolved={handleResolved}
          desdeDesarrollo={enVistaDesarrollo}
          // Si el ticket se reabrió, la solución anterior aparece escrita para editarla
          solucionInicial={incidents.find((inc) => inc.id === resolvingTicket)?.solucion ?? ""}
        />
      )}

      {showCreateModal && (
        <CreateTicketModal
          onClose={() => setShowCreateModal(false)}
          onCreated={() => {
            setShowCreateModal(false);
            fetchTickets();
            fetchStats();
            showToast("Ticket creado correctamente");
          }}
          showAlert={showAlert}
        />
      )}

      <Modal
        isOpen={modal.isOpen}
        onClose={closeModal}
        title={modal.title}
        message={modal.message}
        type={modal.type}
        onConfirm={modal.onConfirm}
        confirmText={modal.confirmText}
        cancelText={modal.cancelText}
        showCancel={modal.showCancel}
      />
    </div>
  );
}