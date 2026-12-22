"use client";

import { useEffect, useState } from "react";
import { X, Eye, CheckCircle, Clock, Loader, UserPlus, MessageSquare, Code2, RotateCcw, Hand, LogOut, MapPin } from "lucide-react";
import { STATUS_ACTION_COLORS } from "@/lib/styles";
import { formatTicketId } from "@/lib/utils";

interface Technician {
  id: string;
  nombre: string;
  documento: string;
}

interface TicketRow {
  id: string;
  asunto: string;
  categoria: string;
  tipo?: string;
  solicitante: string;
  estado: string;
  createdAt: string;
  fechaCierre: string | null;
  agente?: string | null;
  tecnico_id?: string | null;
  enAreaDesarrollo?: boolean;
  devueltoDesarrollo?: boolean;
  atendidoPor?: string | null;
  // Área de Desarrollo: ¿lo tomó el usuario actual? y técnico que lo envió
  tomadoPorMi?: boolean;
  tecnicoEnvioId?: string | null;
  canChangeStatus?: boolean;
  canReopen?: boolean;
  // Ruta (se resuelve en persona): estado de la visita
  rutaEstado?: string | null;
}

// Etiqueta "Ruta" debajo del estado: en qué va la visita del técnico
const RUTA_BADGES: Record<string, { texto: string; clase: string }> = {
  enviado: { texto: "Ruta · Por iniciar", clase: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300" },
  en_ruta: { texto: "Ruta · En camino", clase: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300" },
  en_sitio: { texto: "Ruta · En el punto", clase: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" },
  terminado: { texto: "Ruta · Terminada", clase: "bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-300" },
};

const STATUS_BADGES: Record<string, string> = {
  Abierto: "bg-blue-100 text-blue-700",
  Pendiente: "bg-blue-100 text-blue-700",
  "En Proceso": "bg-amber-100 text-amber-700",
  Resuelto: "bg-green-100 text-green-700",
};

interface TicketTableProps {
  tickets: TicketRow[];
  onStatusChange: (ticketId: string, newStatus: string, comentario?: string) => void;
  onViewDetail: (ticketId: string, desdeAcciones?: boolean) => void;
  onAssignAgent: (ticketId: string, technicianId: string | null) => void;
  onResolve?: (ticketId: string) => void;
  onSendToDesarrollo?: (ticketId: string, motivo: string) => void;
  modoDesarrollo?: boolean;
  onDevolver?: (ticketId: string, motivo: string, tecnicoId: string) => void;
  onReabrir?: (ticketId: string) => void;
  onTomar?: (ticketId: string) => void;
  onSoltar?: (ticketId: string) => void;
  // Seguimiento de técnicos: el coordinador envía al técnico a visitar el punto
  onEnviarDesplazamiento?: (ticketId: string) => void;
  // Volver desde el detalle: reabre las Acciones de este ticket
  reabrirAccionesDe?: string | null;
  onAccionesReabiertas?: () => void;
  technicians?: Technician[];
  canAssign?: boolean;
  canChangeStatus?: boolean;
  techniciansLoading?: boolean;
  techniciansError?: boolean;
}

function ActionMenu({
  ticketId,
  currentStatus,
  currentAgente,
  currentTecnicoId,
  technicians,
  canAssign,
  canChangeStatus,
  techniciansLoading,
  techniciansError,
  onStatusChange,
  onViewDetail,
  onAssignAgent,
  onResolve,
  enAreaDesarrollo,
  onSendToDesarrollo,
  modoDesarrollo,
  onDevolver,
  canReopen,
  onReabrir,
  atendidoPor,
  tomadoPorMi,
  tecnicoEnvioId,
  onTomar,
  onSoltar,
  onEnviarDesplazamiento,
  abrirAhora,
  onAbierto,
}: {
  ticketId: string;
  currentStatus: string;
  currentAgente?: string | null;
  currentTecnicoId?: string | null;
  technicians: Technician[];
  canAssign: boolean;
  canChangeStatus: boolean;
  techniciansLoading: boolean;
  techniciansError: boolean;
  onStatusChange: (id: string, status: string, comentario?: string) => void;
  onViewDetail: (id: string, desdeAcciones?: boolean) => void;
  onAssignAgent: (id: string, technicianId: string | null) => void;
  onResolve?: (id: string) => void;
  enAreaDesarrollo?: boolean;
  onSendToDesarrollo?: (id: string, motivo: string) => void;
  modoDesarrollo?: boolean;
  onDevolver?: (id: string, motivo: string, tecnicoId: string) => void;
  canReopen?: boolean;
  onReabrir?: (id: string) => void;
  atendidoPor?: string | null;
  tomadoPorMi?: boolean;
  tecnicoEnvioId?: string | null;
  onTomar?: (id: string) => void;
  onSoltar?: (id: string) => void;
  onEnviarDesplazamiento?: (id: string) => void;
  abrirAhora?: boolean;
  onAbierto?: () => void;
}) {
  const [showCommentInput, setShowCommentInput] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);
  const [comentario, setComentario] = useState("");
  const [open, setOpen] = useState(false);
    const [showMotivo, setShowMotivo] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [showDevolver, setShowDevolver] = useState(false);
  const [tecnicoDevolver, setTecnicoDevolver] = useState("");

  // Al volver desde el detalle (flecha), se reabren estas Acciones
  useEffect(() => {
    if (abrirAhora) {
      setOpen(true);
      onAbierto?.();
    }
  }, [abrirAhora, onAbierto]);

  const statusOptions = [
    { label: "Pendiente", value: "pendiente", icon: Clock, color: STATUS_ACTION_COLORS.pendiente },
    { label: "En Proceso", value: "en_proceso", icon: Loader, color: STATUS_ACTION_COLORS.en_proceso },
    { label: "Resuelto", value: "resuelto", icon: CheckCircle, color: STATUS_ACTION_COLORS.resuelto },
  ];

    const safeStatus = 
    currentStatus === "Abierto" ? "abierto"
    : currentStatus === "Pendiente" ? "pendiente"
    : currentStatus === "En Proceso" ? "en_proceso"
    : "resuelto";

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="h-8 px-3 rounded-lg bg-[#25207E] hover:bg-[#1f1a63] text-white text-xs font-semibold font-inter border-none cursor-pointer"
      >
        Acciones
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Acciones del ticket"
            className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-gray-700">
              <div>
                <h2 className="text-base font-bold text-gray-900 dark:text-gray-100">Acciones del ticket</h2>
                {currentAgente && <p className="text-xs text-gray-500 mt-1">Técnico: {currentAgente}</p>}
              </div>
              <button
                onClick={() => setOpen(false)}
                aria-label="Cerrar"
                className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <button
                onClick={() => {
                  onViewDetail(ticketId, true);
                  setOpen(false);
                }}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-gray-200 dark:border-gray-700 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-200"
              >
                <Eye size={16} />
                Ver detalle y Seguimiento
              </button>

              {/* Reabrir: solo tickets resueltos, y solo el admin o quien lo resolvió */}
              {safeStatus === "resuelto" && canReopen && onReabrir && (
                <button
                  onClick={() => {
                    onReabrir(ticketId);
                    setOpen(false);
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-amber-200 bg-amber-50 py-2.5 text-sm font-medium text-amber-700"
                >
                  <RotateCcw size={16} />
                  Reabrir ticket
                </button>
              )}

              
              {/* Área de Desarrollo: sin asignar → Tomar; de otro → solo se ve quién lo tiene */}
              {modoDesarrollo && enAreaDesarrollo && safeStatus !== "resuelto" && !atendidoPor && onTomar && (
                <button
                  onClick={() => {
                    onTomar(ticketId);
                    setOpen(false);
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 py-2.5 text-sm font-medium text-blue-700"
                >
                  <Hand size={16} />
                  Tomar ticket
                </button>
              )}
              {modoDesarrollo && enAreaDesarrollo && safeStatus !== "resuelto" && atendidoPor && !tomadoPorMi && (
                <p className="rounded-lg bg-gray-50 dark:bg-gray-800 p-3 text-center text-sm text-gray-600 dark:text-gray-300">
                  Este ticket lo tiene <strong>{atendidoPor}</strong>
                </p>
              )}

              {/* Admin: quitarle el ticket a un desarrollador que no puede seguir */}
              {!modoDesarrollo && enAreaDesarrollo && safeStatus !== "resuelto" && atendidoPor && onSoltar && (
                <button
                  onClick={() => {
                    onSoltar(ticketId);
                    setOpen(false);
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-gray-200 bg-gray-50 py-2.5 text-sm font-medium text-gray-700"
                >
                  <LogOut size={16} />
                  Quitarle el ticket a {atendidoPor}
                </button>
              )}

              {/* Área de Desarrollo: resolver, devolver o soltar (solo quien lo tomó) */}
              {modoDesarrollo && enAreaDesarrollo && safeStatus !== "resuelto" && tomadoPorMi && (
                <section className="space-y-2">
                  <button
                    onClick={() => {
                      onResolve?.(ticketId);
                      setOpen(false);
                    }}
                    className="w-full flex items-center justify-center gap-2 rounded-lg border border-green-200 bg-green-50 py-2.5 text-sm font-medium text-green-700"
                  >
                    <CheckCircle size={16} />
                    Marcar como resuelto
                  </button>

                  {onDevolver && !showDevolver && (
                    <button
                      onClick={() => {
                        // Preselecciona el técnico que lo envió, si sigue en la lista
                        const envio = technicians.some((t) => t.id === tecnicoEnvioId) ? tecnicoEnvioId! : "";
                        setTecnicoDevolver(envio);
                        setShowDevolver(true);
                      }}
                      className="w-full flex items-center justify-center gap-2 rounded-lg border border-orange-200 bg-orange-50 py-2.5 text-sm font-medium text-orange-700"
                    >
                      Devolver ticket
                    </button>
                  )}

                  {onDevolver && showDevolver && (
                    <div className="rounded-lg border border-orange-200 bg-orange-50 p-3">
                      <p className="text-xs font-semibold text-orange-900 mb-2">
                        ¿A qué técnico se lo devuelves? (Obligatorio)
                      </p>
                      {techniciansError ? (
                        <p className="mb-3 text-xs text-red-600">No se pudo cargar la lista de técnicos. Cierra y vuelve a abrir.</p>
                      ) : (
                        <select
                          value={tecnicoDevolver}
                          onChange={(e) => setTecnicoDevolver(e.target.value)}
                          disabled={techniciansLoading}
                          className="mb-3 w-full rounded border p-2 text-sm outline-none dark:bg-gray-900 dark:border-gray-700 dark:text-white"
                        >
                          <option value="">{techniciansLoading ? "Cargando técnicos..." : "Elige un técnico"}</option>
                          {technicians.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.nombre}
                            </option>
                          ))}
                        </select>
                      )}
                      <p className="text-xs font-semibold text-orange-900 mb-2">
                        ¿Por qué lo devuelves? (Obligatorio)
                      </p>
                      <textarea
                        value={motivo}
                        onChange={(e) => setMotivo(e.target.value)}
                        className="w-full h-20 p-2 rounded border text-sm outline-none resize-none dark:bg-gray-900 dark:border-gray-700 dark:text-white"
                        placeholder="Ej: No es un error del sistema, es del equipo físico"
                      />
                      <div className="flex justify-end gap-2 mt-2">
                        <button
                          onClick={() => {
                            setShowDevolver(false);
                            setMotivo("");
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-gray-600 bg-gray-200 rounded"
                        >
                          Cancelar
                        </button>
                        <button
                          onClick={() => {
                            onDevolver(ticketId, motivo.trim(), tecnicoDevolver);
                            setShowDevolver(false);
                            setMotivo("");
                            setOpen(false);
                          }}
                          disabled={motivo.trim().length < 3 || !tecnicoDevolver}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-orange-600 rounded disabled:opacity-40"
                        >
                          Devolver
                        </button>
                      </div>
                    </div>
                  )}

                  {onSoltar && !showDevolver && (
                    <button
                      onClick={() => {
                        onSoltar(ticketId);
                        setOpen(false);
                      }}
                      className="w-full flex items-center justify-center gap-2 rounded-lg border border-gray-200 bg-gray-50 py-2.5 text-sm font-medium text-gray-700"
                    >
                      <LogOut size={16} />
                      Soltar ticket (para que otro lo tome)
                    </button>
                  )}
                </section>
              )}

              {/* Resuelto: cerrado. No se asigna ni se quita el técnico hasta reabrirlo */}
              {canAssign && safeStatus === "resuelto" && canReopen && (
                <p className="rounded-lg bg-gray-50 dark:bg-gray-800 p-3 text-center text-xs text-gray-500 dark:text-gray-400 font-inter">
                  Este ticket está resuelto. Para asignarlo a otro técnico, primero reábrelo.
                </p>
              )}
              {canAssign && safeStatus !== "resuelto" && (
                <section>
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-gray-100">
                    <UserPlus size={16} />
                    Asignar a un técnico
                  </h3>
                  {techniciansError ? (
                    <p className="rounded-lg bg-red-50 dark:bg-red-950/30 p-3 text-sm text-red-600 dark:text-red-300">
                      No se pudo cargar la lista de técnicos. Cierra y vuelve a abrir las acciones.
                    </p>
                  ) : techniciansLoading ? (
                    <p className="rounded-lg bg-gray-50 dark:bg-gray-800 p-3 text-sm text-gray-500">
                      Cargando técnicos...
                    </p>
                  ) : technicians.length === 0 ? (
                    <p className="rounded-lg bg-gray-50 dark:bg-gray-800 p-3 text-sm text-gray-500">
                      No hay técnicos activos disponibles.
                    </p>
                  ) : (
                    <div className="max-h-48 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-700">
                      {technicians.map((technician) => (
                        <button
                          key={technician.id}
                          // No se cierra: el cuadro sigue abierto y muestra el técnico nuevo
                          onClick={() => onAssignAgent(ticketId, technician.id)}
                          className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-[#EEEDF8] dark:hover:bg-gray-800"
                        >
                          <span>
                            <span className="block text-sm font-medium text-gray-800 dark:text-gray-100">
                              {technician.nombre}
                            </span>
                            <span className="block text-xs text-gray-500">{technician.documento}</span>
                          </span>
                          {currentTecnicoId === technician.id && (
                            <span className="text-xs font-semibold text-[#25207E]">Asignado</span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                  {currentTecnicoId && (
                    <button
                      onClick={() => onAssignAgent(ticketId, null)}
                      className="mt-2 text-xs font-medium text-red-600 hover:underline"
                    >
                      Quitar asignación
                    </button>
                  )}

                  {/* Ruta: el ticket se resuelve en persona; el técnico asignado lo ve en su app */}
                  {onEnviarDesplazamiento && !enAreaDesarrollo && (
                    <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 dark:bg-indigo-950/30 dark:border-indigo-800 p-3">
                      {currentTecnicoId ? (
                        <>
                          <button
                            onClick={() => {
                              onEnviarDesplazamiento(ticketId);
                              setOpen(false);
                            }}
                            className="flex w-full items-center gap-2 text-sm font-medium text-indigo-800 dark:text-indigo-200"
                          >
                            <MapPin size={16} />
                            Resolver en ruta (en persona)
                          </button>
                          <p className="mt-1 text-xs text-indigo-700 dark:text-indigo-300">
                            {currentAgente ? `${currentAgente} lo verá` : "El técnico lo verá"} en su app para ir al punto.
                          </p>
                        </>
                      ) : (
                        <p className="flex items-center gap-2 text-xs text-indigo-700 dark:text-indigo-300">
                          <MapPin size={14} />
                          Para resolver en ruta, primero asigna un técnico.
                        </p>
                      )}
                    </div>
                  )}


                  {/* Área de Desarrollo: se envía al equipo, nunca a un desarrollador por nombre */}
                  {onSendToDesarrollo && !enAreaDesarrollo && (
                    <div className="mt-3 rounded-lg border border-teal-200 bg-teal-50 dark:bg-teal-950/30 dark:border-teal-800 p-3">
                      {!showMotivo ? (
                        <button
                          onClick={() => setShowMotivo(true)}
                          className="flex w-full items-center gap-2 text-sm font-medium text-teal-800 dark:text-teal-200"
                        >
                          <Code2 size={16} />
                          Área de Desarrollo
                        </button>
                      ) : (
                        <div>
                          <p className="text-xs font-semibold text-teal-900 dark:text-teal-100 mb-2">
                            ¿Por qué lo envías al Área de Desarrollo? (Obligatorio)
                          </p>
                          <textarea
                            value={motivo}
                            onChange={(e) => setMotivo(e.target.value)}
                            className="w-full h-20 p-2 rounded border text-sm outline-none resize-none dark:bg-gray-900 dark:border-gray-700 dark:text-white"
                            placeholder="Ej: El aplicativo muestra un error al facturar"
                          />
                          <div className="flex justify-end gap-2 mt-2">
                            <button
                              onClick={() => {
                                setShowMotivo(false);
                                setMotivo("");
                              }}
                              className="px-3 py-1.5 text-xs font-medium text-gray-600 bg-gray-200 rounded"
                            >
                              Cancelar
                            </button>
                            <button
                              onClick={() => {
                                onSendToDesarrollo(ticketId, motivo.trim());
                                setShowMotivo(false);
                                setMotivo("");
                                setOpen(false);
                              }}
                              disabled={motivo.trim().length < 3}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-teal-600 rounded disabled:opacity-40"
                            >
                              Enviar al Área de Desarrollo
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                </section>
              )}

             {canChangeStatus && safeStatus !== "resuelto" && (
                <section>
                  <h3 className="mb-2 text-sm font-semibold text-gray-800 dark:text-gray-100">Cambiar estado</h3>

                  {!showCommentInput ? (
                    <div className="flex flex-wrap gap-2">
                    {statusOptions
  // "Abierto" no se elige a mano: lo pone el sistema cuando nadie tiene el ticket
  .filter((option) => option.value !== safeStatus)
  .map((option) => {
    const Icon = option.icon;
    return (
      <button
        key={option.value}
        onClick={() => {
          if (option.value === "resuelto" && onResolve) {
            onResolve(ticketId);
          } else {
            onStatusChange(ticketId, option.value);
          }
          setOpen(false);
        }}
        className={`flex items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2 text-sm ${option.color}`}
      >
        <Icon size={14} />
        {option.label}
      </button>
    );
  })}
                    </div>
                  ) : (
                    <div className="mt-2 p-3 border rounded-lg bg-gray-50 dark:bg-gray-800">
                      <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">
                        Escribe el comentario de seguimiento (Obligatorio):
                      </p>
                      <textarea
                        value={comentario}
                        onChange={(e) => setComentario(e.target.value)}
                        className="w-full h-20 p-2 rounded border text-sm outline-none resize-none dark:bg-gray-900 dark:border-gray-700 dark:text-white"
                        placeholder="Ej: Se realiza traslado de batería..."
                      />
                      <div className="flex justify-end gap-2 mt-2">
                        <button
                          onClick={() => {
                            setShowCommentInput(false);
                            setComentario("");
                            setPendingStatus(null);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-gray-600 bg-gray-200 rounded"
                        >
                          Cancelar
                        </button>
                        <button
                          onClick={() => {
                            if (!comentario.trim()) {
                              alert("El comentario es obligatorio");
                              return;
                            }
                            if (pendingStatus) {
                              onStatusChange(ticketId, pendingStatus, comentario);
                            }
                            setOpen(false);
                            setShowCommentInput(false);
                            setComentario("");
                            setPendingStatus(null);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-[#25207E] rounded"
                        >
                          Guardar
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function TicketTable({
  tickets,
  onStatusChange,
  onViewDetail,
  onAssignAgent,
  onResolve,
    onSendToDesarrollo,
      modoDesarrollo = false,
  onDevolver,
  onReabrir,
  onTomar,
  onSoltar,
  onEnviarDesplazamiento,
  reabrirAccionesDe,
  onAccionesReabiertas,
  technicians = [],
  canAssign = false,
  canChangeStatus = false,
  techniciansLoading = false,
  techniciansError = false,
}: TicketTableProps) {
  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl overflow-visible">
      <div className="grid grid-cols-[90px_minmax(150px,1fr)_120px_110px_140px_100px_100px_90px] bg-[#EEF2FF] dark:bg-gray-800 px-5">
        {["ID TICKET", "ASUNTO", "TIPO", "SOLICITANTE", "ESTADO", modoDesarrollo ? "ATENDIDO POR" : "ASIGNADO A", "CREADO", "CIERRE", "ACCIONES"].map(
          (col) => (
            <div
              key={col}
              className="py-3.5 px-2 text-[11px] font-semibold text-gray-600 dark:text-gray-400 font-inter uppercase tracking-[0.5px]"
            >
              {col}
            </div>
          )
        )}
      </div>

      {tickets.length === 0 && (
        <div className="text-center py-12">
          <p className="text-sm text-gray-400 dark:text-gray-400 font-inter">No se encontraron tickets</p>
        </div>
      )}
      {(Array.isArray(tickets) ? tickets : []).map((ticket) => (
        <div
          key={ticket.id}
          className="grid grid-cols-[90px_minmax(150px,1fr)_120px_110px_140px_100px_100px_90px] px-5 border-t border-gray-100 dark:border-gray-700 items-center min-h-[56px]"
        >
          <div className="py-3 px-2">
            <span className="text-[13px] font-medium text-[var(--brand)] font-inter">
              {formatTicketId(ticket.id)}
            </span>
          </div>

          <div className="py-3 px-2">
            <p className="text-[13px] font-semibold text-gray-800 dark:text-gray-100 font-inter">
              {ticket.asunto}
            </p>
            <p className="text-[11px] text-gray-400 dark:text-gray-400 font-inter mt-0.5">
              {ticket.categoria}
            </p>
          </div>

          <div className="py-3 px-2">
            <span className="text-[12px] font-medium text-gray-700 dark:text-gray-200 font-inter">
              {ticket.tipo || "Sin tipo"}
            </span>
          </div>

          <div className="py-3 px-2">
            <span className="text-[13px] text-gray-800 dark:text-gray-100 font-inter font-medium">
              {ticket.solicitante}
            </span>
          </div>

          <div className="py-3 px-2">
            <span
              className={`inline-block px-2.5 py-[3px] rounded-full text-[11px] font-semibold font-inter ${STATUS_BADGES[ticket.estado] || "bg-gray-100 text-gray-600"}`}
            >
              {ticket.estado}
            </span>
            {ticket.rutaEstado && RUTA_BADGES[ticket.rutaEstado] && (
              <span
                className={`mt-1 flex w-fit items-center gap-1 px-2 py-[2px] rounded-full text-[10px] font-semibold font-inter ${RUTA_BADGES[ticket.rutaEstado].clase}`}
              >
                <MapPin size={10} />
                {RUTA_BADGES[ticket.rutaEstado].texto}
              </span>
            )}
          </div>

          <div className="py-3 px-2">
            {modoDesarrollo ? (
              ticket.enAreaDesarrollo ? (
                ticket.atendidoPor ? (
                  <span className="block truncate text-[12px] text-gray-700 dark:text-gray-300 font-inter" title={ticket.atendidoPor}>
                    {ticket.atendidoPor}
                  </span>
                ) : (
                  <span className="block truncate text-[12px] text-gray-700 dark:text-gray-300 font-inter">
                    Sin asignar
                  </span>
                )
              ) : (
                <span className="inline-block px-2 py-[3px] rounded-full text-[11px] font-semibold font-inter bg-gray-100 text-gray-600">
                  {ticket.devueltoDesarrollo ? "Devuelto" : "Fuera del área"}
                </span>
              )
            ) : ticket.enAreaDesarrollo ? (
              // En el Área de Desarrollo: el admin ve si un desarrollador ya lo tomó
              <span className="flex flex-col items-start gap-0.5">
                <span
                  className="block max-w-full truncate text-[12px] font-semibold text-orange-600 dark:text-orange-400 font-inter"
                  title={ticket.atendidoPor || "Área de Desarrollo"}
                >
                  {ticket.atendidoPor || "Área de Desarrollo"}
                </span>
                <span className="text-[11px] text-gray-500 dark:text-gray-400 font-inter">
                  {ticket.atendidoPor ? "Desarrollo" : "Sin tomar"}
                </span>
              </span>
            ) : ticket.devueltoDesarrollo ? (
              // Devuelto por Desarrollo: el técnico que lo recibió y la marca
              <span className="flex flex-col items-start gap-1">
                {ticket.agente && (
                  <span className="block max-w-full truncate text-[12px] text-gray-700 dark:text-gray-300 font-inter" title={ticket.agente}>
                    {ticket.agente}
                  </span>
                )}
                <span className="inline-block px-2 py-[3px] rounded-full text-[11px] font-semibold font-inter bg-orange-100 text-orange-700">
                  Devuelto
                </span>
              </span>
            ) : (
              <span
                className="block truncate text-[12px] text-gray-700 dark:text-gray-300 font-inter"
                title={ticket.agente || "Sin asignar"}
              >
                {ticket.agente || "Sin asignar"}
              </span>
            )}
          </div>

          <div className="py-3 px-2">
            <span className="text-[12px] text-gray-500 dark:text-gray-400 font-inter">
              {ticket.createdAt}
            </span>
          </div>

          <div className="py-3 px-2">
            <span className="text-[12px] text-gray-500 dark:text-gray-400 font-inter">
              {ticket.fechaCierre || "—"}
            </span>
          </div>

          <div className="py-3 px-2 flex justify-center">
            <ActionMenu
              ticketId={ticket.id}
              currentStatus={ticket.estado}
              currentAgente={ticket.agente}
              currentTecnicoId={ticket.tecnico_id}
              technicians={technicians}
              canAssign={canAssign}
              canChangeStatus={ticket.canChangeStatus ?? canChangeStatus}
              techniciansLoading={techniciansLoading}
              techniciansError={techniciansError}
              onStatusChange={onStatusChange}
              onViewDetail={onViewDetail}
              onAssignAgent={onAssignAgent}
              onResolve={onResolve}
                            enAreaDesarrollo={ticket.enAreaDesarrollo}
              onSendToDesarrollo={onSendToDesarrollo}
                            modoDesarrollo={modoDesarrollo}
              onDevolver={onDevolver}
              canReopen={ticket.canReopen}
              onReabrir={onReabrir}
              atendidoPor={ticket.atendidoPor}
              tomadoPorMi={ticket.tomadoPorMi}
              tecnicoEnvioId={ticket.tecnicoEnvioId}
              onTomar={onTomar}
              onSoltar={onSoltar}
              onEnviarDesplazamiento={onEnviarDesplazamiento}
              abrirAhora={reabrirAccionesDe === ticket.id}
              onAbierto={onAccionesReabiertas}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
