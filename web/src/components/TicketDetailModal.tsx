"use client";

import { X, Clock, User, Phone, MapPin, ArrowLeft, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { exportarSeguimiento } from "@/lib/exportarSeguimiento";
import type { Incident } from "@hub/shared/types/incident";
import { STATUS_BADGES } from "@/lib/styles";
import { formatDate, ESTADO_LABELS, formatTicketId, puedeComoAdmin } from "@/lib/utils";
import IncidentPhoto from "@/components/IncidentPhoto";
import ChatSeguimiento from "@/components/ChatSeguimiento";

interface TicketDetailModalProps {
  incident: Incident | null;
  onClose: () => void;
  onBack?: () => void; // Flecha "Volver a Acciones" (solo si se abrió desde Acciones)
}

// Detalle del ticket (izquierda) y chat de seguimiento (derecha).
// El historial de seguimiento ahora vive dentro del chat.
export default function TicketDetailModal({ incident, onClose, onBack }: TicketDetailModalProps) {
  const { user } = useAuth();
  const [exportando, setExportando] = useState(false);
  const [errorExport, setErrorExport] = useState("");
  // Exportar el seguimiento: solo el admin y solo cuando el ticket ya está resuelto
  const puedeExportar = puedeComoAdmin(user) && incident?.estado === "resuelto";

  const exportar = async () => {
    if (!incident) return;
    setExportando(true);
    setErrorExport("");
    try {
      await exportarSeguimiento(incident);
    } catch {
      setErrorExport("No se pudo generar el Excel. Intenta de nuevo.");
    } finally {
      setExportando(false);
    }
  };
  if (!incident) return null;

  const status = ESTADO_LABELS[incident.estado] || incident.estado;
  const statusBadge = STATUS_BADGES[incident.estado] || "bg-gray-500 text-white";

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/40 z-[100] overflow-y-auto"
    >
      <div className="flex min-h-full items-center justify-center p-6">
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex flex-col lg:flex-row items-stretch gap-5 w-full max-w-[1000px]"
        >
          {/* Detalle del ticket */}
          <div className="bg-white dark:bg-gray-900 rounded-2xl w-full lg:w-[560px] shadow-[0_20px_60px_rgba(0,0,0,0.15)] dark:shadow-gray-900/30 flex flex-col">
            {/* Header */}
            <div className="bg-[#F8F8FC] dark:bg-gray-950 px-6 py-5 border-b border-gray-200 dark:border-gray-700 flex items-start justify-between rounded-t-2xl">
              <div>
                {onBack && (
                  <button
                    onClick={onBack}
                    className="mb-2 -ml-1 flex items-center gap-1.5 rounded-lg px-1 py-0.5 text-[13px] font-semibold text-[#25207E] dark:text-indigo-300 hover:underline"
                  >
                    <ArrowLeft size={16} strokeWidth={2.5} />
                    Volver a Acciones
                  </button>
                )}
                <div className="flex items-center gap-3 mb-2">
                  <span className="text-base font-bold text-gray-900 dark:text-white font-inter">
                    {formatTicketId(incident.id)}
                  </span>
                  <span
                    className={`inline-block px-2.5 py-[3px] rounded-full text-[11px] font-semibold font-inter ${statusBadge}`}
                  >
                    {status}
                  </span>
                </div>
                <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100 font-inter leading-snug">
                  {incident.descripcion}
                </h2>
              </div>
              <button
                onClick={onClose}
                aria-label="Cerrar"
                className="w-8 h-8 flex items-center justify-center rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 cursor-pointer shrink-0 ml-4"
              >
                <X size={14} color="#6B7280" strokeWidth={2} />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5 flex flex-col gap-6 flex-1">
              <div className="grid grid-cols-2 gap-4">
                <InfoBlock icon={User} label="Nombre del Solicitante" value={(incident as any).reportante_nombre || "No registrado"} />
                <InfoBlock icon={User} label="Cédula del Solicitante" value={(incident as any).reportante_cedula || "No registrado"} />

                {incident.nombre !== incident.punto_venta && (
                  <InfoBlock icon={User} label="Usuario del Punto" value={incident.nombre} />
                )}
                <InfoBlock icon={User} label="Código del punto" value={incident.documento} />
                <InfoBlock icon={Phone} label="Teléfono" value={incident.telefono || "—"} />
                <InfoBlock icon={MapPin} label="Punto de Venta" value={incident.punto_venta} />
                <InfoBlock icon={Clock} label="Estado" value={status} />

                <div className="col-span-2">
                  <InfoBlock
                    icon={User}
                    label={incident.en_area_desarrollo ? "Asignado" : "Técnico asignado"}
                    value={
                      incident.en_area_desarrollo
                        ? // En el área: quién lo tomó, o que nadie lo ha tomado
                          incident.atendido_por_nombre
                          ? `Área de Desarrollo: ${incident.atendido_por_nombre}`
                          : "Área de Desarrollo (sin tomar)"
                        : incident.agente || "Sin asignar"
                    }
                  />
                </div>
                {incident.estado === "resuelto" && (
                  <>
                    <InfoBlock icon={User} label="Resuelto por" value={incident.cerrado_por_nombre || "—"} />
                    <InfoBlock icon={Clock} label="Fecha de cierre" value={incident.fecha_cierre ? formatDate(incident.fecha_cierre) : "—"} />
                  </>
                )}
              </div>

              {/* FOTOS DEL REPORTE */}
              {incident.imagenes && incident.imagenes.length > 0 && (
                <div className="border-t border-gray-100 dark:border-gray-800 pt-4">
                  <p className="text-[11px] font-semibold text-gray-400 dark:text-gray-400 font-inter uppercase tracking-[0.3px] mb-3">
                    Fotos del reporte
                  </p>
                  <div className="flex gap-3 overflow-x-auto pb-2">
                    {incident.imagenes.map((imgKey, index) => (
                      <IncidentPhoto key={imgKey} imageKey={imgKey} alt={`Foto ${index + 1}`} />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Exportar el seguimiento de este ticket (admin, ticket resuelto) */}
            {puedeExportar && (
              <div className="px-6 pb-4">
                <button
                  onClick={exportar}
                  disabled={exportando}
                  className="w-full flex items-center justify-center gap-2 rounded-lg border border-green-200 bg-green-50 py-2.5 text-sm font-semibold text-green-700 disabled:opacity-60"
                >
                  <FileSpreadsheet size={16} />
                  {exportando ? "Generando Excel..." : "Exportar seguimiento (Excel)"}
                </button>
                {errorExport && <p className="mt-1 text-xs text-red-500 font-inter">{errorExport}</p>}
              </div>
            )}

            {/* Footer */}
            <div className="bg-[#F8F8FC] dark:bg-gray-950 px-6 py-3 border-t border-gray-200 dark:border-gray-700 flex justify-between items-center rounded-b-2xl">
              <span className="text-[11px] text-gray-400 dark:text-gray-400 font-inter">
                Creado: {formatDate(incident.created_at)}
              </span>
              <span className="text-[11px] text-gray-400 dark:text-gray-400 font-inter">
                Actualizado: {formatDate(incident.updated_at)}
              </span>
            </div>
          </div>

          {/* Chat de seguimiento */}
          <ChatSeguimiento incidentId={incident.id} />
        </div>
      </div>
    </div>
  );
}

function InfoBlock({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof User;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <div className="w-8 h-8 rounded-lg bg-[#EEEDF8] flex items-center justify-center shrink-0 mt-0.5">
        <Icon size={14} color="var(--brand)" strokeWidth={2} />
      </div>
      <div>
        <p className="text-[11px] font-semibold text-gray-400 dark:text-gray-400 font-inter uppercase tracking-[0.3px]">
          {label}
        </p>
        <p className="text-[13px] font-medium text-gray-800 dark:text-gray-100 font-inter mt-0.5">
          {value}
        </p>
      </div>
    </div>
  );
}