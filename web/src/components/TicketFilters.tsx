"use client";

import { Search, Download, ChevronDown } from "lucide-react";
import { CATEGORIAS, GRUPOS } from "@/lib/categorias";

interface TicketFiltersProps {
  searchTerm: string;
  estadoFilter: string;
  grupoFilter: string;
  tipoFilter: string;
  dateFilter: string;
  onSearchChange: (v: string) => void;
  onEstadoChange: (v: string) => void;
  onGrupoChange: (v: string) => void;
  onTipoChange: (v: string) => void;
  onDateChange: (v: string) => void;
  onExport?: () => void;
  asignadoFilter?: string;                               // "Todos", "sin_asignar" o el id de un técnico
  tecnicos?: { id: string; nombre: string }[];           // Lista para el filtro "Asignado a"
  onAsignadoChange?: (v: string) => void;                // Si no se pasa, el filtro no se muestra
  desarrolladorFilter?: string;                          // "Todos" o el id de un desarrollador
  desarrolladores?: { id: string; nombre: string }[];    // Lista para el filtro "Desarrollador"
  onDesarrolladorChange?: (v: string) => void;           // Solo el admin (si no se pasa, no se muestra)
}

const selectClass =
  "h-9 px-3 border border-[#E5E7EB] dark:border-gray-700 rounded-lg bg-white dark:bg-gray-900 text-[13px] font-inter text-[#1F2937] dark:text-gray-100 outline-none cursor-pointer appearance-none pr-8";

export default function TicketFilters({
  searchTerm,
  estadoFilter,
  grupoFilter,
  tipoFilter,
  dateFilter,
  onSearchChange,
  onEstadoChange,
  onGrupoChange,
  onTipoChange,
  onDateChange,
  asignadoFilter = "Todos",
  tecnicos = [],
  onAsignadoChange,
  desarrolladorFilter = "Todos",
  desarrolladores = [],
  onDesarrolladorChange,
  onExport,
}: TicketFiltersProps) {
  return (
    <div className="bg-white dark:bg-gray-900 border border-[#E5E7EB] dark:border-gray-700 rounded-[10px] min-h-[60px] py-3 flex-wrap  flex items-center px-4 gap-3 mb-5">
      <div className="relative flex-1 max-w-[340px]">
        <Search
          size={16}
          color="#9CA3AF"
          strokeWidth={2}
          className="absolute left-3 top-1/2 -translate-y-1/2"
        />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filtrar por asunto o ID..."
          className="w-full h-9 pl-9 pr-3 border border-[#E5E7EB] dark:border-gray-700 rounded-lg bg-white dark:bg-gray-900 text-[13px] font-inter text-[#1F2937] dark:text-gray-100 outline-none placeholder:text-[#9CA3AF] dark:placeholder:text-gray-400"
        />
      </div>

            {/* Filtro 1: Estado */}
      <div className="relative">
        <select
          value={estadoFilter}
          onChange={(e) => onEstadoChange(e.target.value)}
          className={selectClass}
        >
          <option value="Todos">Estado: Todos</option>
          <option value="abierto">Abierto</option>
          <option value="pendiente">Pendiente</option>
          <option value="en_proceso">En Proceso</option>
          <option value="resuelto">Resuelto</option>
        </select>
        <ChevronDown
          size={14}
          color="#9CA3AF"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
        />
      </div>

            {/* Filtro 2: Tipo de incidente, primero el grupo */}
      <div className="relative">
        <select
          value={grupoFilter}
          onChange={(e) => onGrupoChange(e.target.value)}
          className={`${selectClass} max-w-[230px]`}
        >
          <option value="Todos">Tipo: Todos</option>
          {GRUPOS.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </select>
        <ChevronDown
          size={14}
          color="#9CA3AF"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
        />
      </div>

      {/* Filtro 2b: el problema exacto, solo cuando se eligió un grupo */}
      {grupoFilter !== "Todos" && (
        <div className="relative">
          <select
            value={tipoFilter}
            onChange={(e) => onTipoChange(e.target.value)}
            className={`${selectClass} max-w-[260px]`}
          >
            <option value="Todos">Problema: Todos</option>
            {CATEGORIAS.filter((c) => c.grupo === grupoFilter).map((c) => (
              <option key={c.codigo} value={c.codigo}>
                {c.label}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            color="#9CA3AF"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
        </div>
      )}
            {/* Filtro: Asignado a (solo en Tickets, para ver los de un técnico) */}
      {onAsignadoChange && (
        <div className="relative">
          <select
            value={asignadoFilter}
            onChange={(e) => onAsignadoChange(e.target.value)}
            className={`${selectClass} max-w-[230px]`}
          >
            <option value="Todos">Asignado a: Todos</option>
            <option value="sin_asignar">Sin asignar</option>
            <option value="area_desarrollo">Área de Desarrollo</option>
            <option value="devueltos">Devueltos por Desarrollo</option>
            <option value="ruta">Ruta (se resuelven en persona)</option>
            {tecnicos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            color="#9CA3AF"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
        </div>
      )}

      {/* Filtro: Desarrollador (solo el admin): los tickets que tomó, en curso o resueltos */}
      {onDesarrolladorChange && (
        <div className="relative">
          <select
            value={desarrolladorFilter}
            onChange={(e) => onDesarrolladorChange(e.target.value)}
            className={`${selectClass} max-w-[230px]`}
          >
            <option value="Todos">Desarrollador: Todos</option>
            {desarrolladores.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nombre}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            color="#9CA3AF"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
        </div>
      )}

      {/* Filtro 3: Fecha */}
      <div className="relative">
        <select
          value={dateFilter}
          onChange={(e) => onDateChange(e.target.value)}
          className={selectClass}
        >
          <option value="all">Todo el historial</option>
          <option value="30d">Últimos 30 días</option>
          <option value="7d">Últimos 7 días</option>
          <option value="today">Hoy</option>
        </select>
        <ChevronDown
          size={14}
          color="#9CA3AF"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
        />
      </div>

      {onExport && (
      <button
        onClick={onExport}
        className="w-9 h-9 flex items-center justify-center border border-[#E5E7EB] dark:border-gray-700 rounded-lg bg-white dark:bg-gray-900 cursor-pointer"
      >
        <Download size={16} color="#6B7280" strokeWidth={2} />
        
      </button>
            )}
    </div>
  );
}
