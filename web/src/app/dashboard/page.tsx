"use client";

import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import TicketSummaryCards from "@/components/TicketSummaryCards";
import TicketsTable from "@/components/TicketsTable";
import UserManagement from "@/components/UserManagement";
import { api } from "@/lib/api";
import { getDateRange } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import type { Incident } from "@hub/shared/types/incident";
import type { KpiResponse } from "@hub/shared/types/api";

type IncidentItem = Pick<Incident, "id" | "nombre" | "descripcion" | "urgencia" | "estado" | "created_at">;

export default function DashboardPage() {
  const { user } = useAuth();
  const [kpis, setKpis] = useState<KpiResponse | null>(null);
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [kpiError, setKpiError] = useState(false);
  const [incidentsError, setIncidentsError] = useState(false);

  useEffect(() => {
    // Mismo período y mismos números que la página Tickets al abrirla (últimos 30 días)
    const { start, end } = getDateRange("30d");
    api
      .get<KpiResponse>(`/dashboard/kpis?start=${start}&end=${end}`)
      .then(setKpis)
      .catch(() => setKpiError(true));
    api
      .get<{ items: IncidentItem[] }>("/incidents?limit=5")
      .then((data) => setIncidents(data.items))
      .catch(() => setIncidentsError(true));
  }, []);

  if (kpiError && incidentsError) {
    return (
      <div className="bg-[#F8F8FC] dark:bg-gray-950 min-h-[calc(100vh-70px)] p-8 flex items-center justify-center">
        <div className="text-center">
          <p className="text-lg font-semibold text-gray-900 dark:text-white font-inter">Error al cargar datos</p>
          <p className="text-sm text-gray-500 dark:text-gray-400 font-inter mt-1">No se pudieron conectar con el servidor.</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 h-10 px-5 bg-[#25207E] text-white rounded-lg text-sm font-inter font-semibold"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#F8F8FC] dark:bg-gray-950 min-h-[calc(100vh-70px)] p-4 sm:p-6 lg:p-8">
      <div className="mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-3xl lg:text-[42px] font-bold text-gray-900 dark:text-white font-inter leading-tight">
          Panel de Control
        </h1>
        <p className="mt-1.5 text-xs sm:text-sm text-gray-500 dark:text-gray-400 font-inter">
          Bienvenido de nuevo. Aquí tienes un vistazo del estado actual de tu ecosistema.
        </p>
      </div>

      {/* Tarjetas: las mismas de Tickets, con el mismo período (últimos 30 días) para que coincidan */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-500 dark:text-gray-400 font-inter">Tickets de los últimos 30 días</p>
        {user?.rol === "admin" && kpis && (
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#25207E] dark:text-indigo-300 font-inter">
            <Users size={14} />
            Usuarios activos: {kpis.usuariosActivos.toLocaleString()}
          </span>
        )}
      </div>
      {kpiError ? (
        <p className="mb-6 text-sm text-red-500 font-inter">No se pudieron cargar los números de tickets.</p>
      ) : (
        <TicketSummaryCards
          total={kpis?.totalIncidentes ?? 0}
          abiertos={kpis?.abiertos ?? 0}
          pendientes={kpis?.pendientes ?? 0}
          enProceso={kpis?.enProceso ?? 0}
          resueltos={kpis?.resueltos ?? 0}
          loading={!kpis}
        />
      )}

      {/* El cuadro de usuarios solo lo ve el admin */}
      <div className={`grid grid-cols-1 gap-6 items-start ${user?.rol === "admin" ? "lg:grid-cols-2" : ""}`}>
        <TicketsTable incidents={incidents} />
        {user?.rol === "admin" && <UserManagement />}
      </div>
    </div>
  );
}
