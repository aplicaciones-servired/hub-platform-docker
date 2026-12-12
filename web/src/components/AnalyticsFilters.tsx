"use client";

import { memo, useState } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import DateRangePicker from "./DateRangePicker";
import type { AreaDataPoint, DonutDataPoint } from "./AnalyticsCharts";
import type { Incident } from "@hub/shared/types/incident";
import { api } from "@/lib/api";
import { obtenerTicketsExportacion } from "@/lib/exportar";
import { logger } from "@/lib/logger";
import { formatDateRange, getDateRange } from "@/lib/utils";

// Lo que trae /incidents/export-data: el ticket más su área y quién lo resolvió
import { responsableDe, esDeDesarrollo, resueltoPorLegible } from "@/lib/responsable";

type IncidentExport = Incident & {
  area?: "TI" | "Desarrollo";
  resuelto_por?: string | null;
};
// (atendido_por_nombre ya viene en Incident: el desarrollador que tomó el ticket)

// Filtro de área para el Excel y el PDF: TI = soporte técnico; Desarrollo = lo tiene o lo resolvió el Área de Desarrollo
export type AreaFiltro = "todas" | "TI" | "Desarrollo";
const AREA_LABEL: Record<AreaFiltro, string> = { todas: "Todas las áreas", TI: "Área TI", Desarrollo: "Área de Desarrollo" };

export type FilterPreset = "today" | "week" | "month" | "30d" | "custom";

interface AnalyticsFiltersProps {
  filter: FilterPreset;
  showDatePicker: boolean;
  startDate: string;
  endDate: string;
  appliedRange: { start: string; end: string } | null;
  metrics: { title: string; value: string; desc: string }[];
  areaData: AreaDataPoint[];
  donutData: DonutDataPoint[];
  onFilterChange: (filter: FilterPreset) => void;
  onStartChange: (date: string) => void;
  onEndChange: (date: string) => void;
  onApplyRange: () => void;
  onCancelRange: () => void;
  selectedAgente?: string;
}
// ─────────────────────────────────────────────────────────────
// Helpers de formato
// ─────────────────────────────────────────────────────────────

function fmtDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtDateTime(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtDuracion(minutos: number): string {
  if (minutos < 1) return "< 1 min";
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = Math.round(minutos % 60);
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
}

function colorTiempo(minutos: number | null): string {
  if (minutos === null) return "FF9CA3AF";
  if (minutos < 30) return "FF16A34A";
  if (minutos < 120) return "FFB45309";
  return "FFDC2626";
}

// ─────────────────────────────────────────────────────────────
// Estilos reutilizables
// ─────────────────────────────────────────────────────────────

const AZUL = "FF25207E";
const BLUE = "FF3B82F6";
const GREEN = "FF16A34A";
const AMBER = "FFF59E0B";
const DARK = "FF262626";
const GRAY = "FF7F7F7F";
const LIGHT_AZUL = "FFEEEDF8";
const LIGHT_BLUE = "FFEFF6FF";
const ZEBRA = "FFF9FAFB";
const BORDER = "FFD9D9D9";

function headerStyle(fill: string = AZUL) {
  return {
    font: { bold: true, color: { argb: "FFFFFFFF" }, size: 10, name: "Calibri" },
    fill: { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: fill } },
    alignment: { horizontal: "center" as const, vertical: "middle" as const, wrapText: true },
    border: {
      top: { style: "thin" as const, color: { argb: BORDER } },
      bottom: { style: "thin" as const, color: { argb: BORDER } },
      left: { style: "thin" as const, color: { argb: BORDER } },
      right: { style: "thin" as const, color: { argb: BORDER } },
    },
  };
}

const cellBorder = {
  border: {
    top: { style: "thin" as const, color: { argb: BORDER } },
    bottom: { style: "thin" as const, color: { argb: BORDER } },
    left: { style: "thin" as const, color: { argb: BORDER } },
    right: { style: "thin" as const, color: { argb: BORDER } },
  },
};

const zebraFill = {
  type: "pattern" as const,
  pattern: "solid" as const,
  fgColor: { argb: ZEBRA },
};

// ─────────────────────────────────────────────────────────────
// EXPORTAR EXCEL
// ─────────────────────────────────────────────────────────────

async function handleExport(
  metrics: AnalyticsFiltersProps["metrics"],
  areaData: AreaDataPoint[],
  donutData: DonutDataPoint[],
  appliedRange: { start: string; end: string } | null,
  filter: FilterPreset,
  selectedAgente?: string,
  areaFiltro: AreaFiltro = "todas"
) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "HUB Platform";
  wb.created = new Date();

  const baseDate = new Date();
  const generatedAt = baseDate.toLocaleDateString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const effectiveRange = appliedRange || getDateRange(filter);
  const filtroLabel =
    (selectedAgente ? `  ·  FILTRO APLICADO: Técnico — ${selectedAgente} (solo sus tickets)` : "") +
    (areaFiltro !== "todas" ? `  ·  ${AREA_LABEL[areaFiltro]}` : "");
  const rangeLabel = `Rango: ${formatDateRange(effectiveRange.start, effectiveRange.end)}  ·  Generado: ${generatedAt}${filtroLabel}`;
  const rangeSuffix = `_${effectiveRange.start}_${effectiveRange.end}`;

  // ── Fetch datos ──
  let incidents: IncidentExport[] = [];
  try {
    incidents = await obtenerTicketsExportacion<IncidentExport>({ start: effectiveRange.start, end: effectiveRange.end });
        if (selectedAgente) incidents = incidents.filter((inc) => inc.agente === selectedAgente);
    if (areaFiltro !== "todas") incidents = incidents.filter((inc) => (inc.area ?? "TI") === areaFiltro);
  } catch (err) {
    logger.warn("Export incidents fetch failed", { error: (err as Error).message });
  }

  const totalIncidents = incidents.length;
    // Última fila con datos en la hoja Detalle (los datos empiezan en la fila 6)
  const lastRow = Math.max(6, 5 + incidents.length);

  // ── Cálculos previos ──
  const tiemposGlobales: number[] = [];
  const agMap = new Map<string, { a: number; p: number; ep: number; r: number; tiempos: number[] }>();
  const pvMap = new Map<string, { count: number; tiempos: number[] }>();
  const estadoMap = { abierto: 0, pendiente: 0, en_proceso: 0, resuelto: 0 };
  const dayOfWeek = [0, 0, 0, 0, 0, 0, 0];
  const hourBand = { madrugada: 0, manana: 0, tarde: 0, noche: 0 };
  const timeBuckets = { lt1h: 0, h1_6: 0, h6_24: 0, d1_3: 0, gt3d: 0 };

  for (const inc of incidents) {
    if (inc.estado === "abierto") estadoMap.abierto++;
    else if (inc.estado === "pendiente") estadoMap.pendiente++;
    else if (inc.estado === "en_proceso") estadoMap.en_proceso++;
    else if (inc.estado === "resuelto") estadoMap.resuelto++;

    // Técnico, o el desarrollador que tomó el caso marcado "(Desarrollo)"
    const ag = responsableDe(inc);
    const e = agMap.get(ag) || { a: 0, p: 0, ep: 0, r: 0, tiempos: [] };
    if (inc.estado === "abierto") e.a++;
    else if (inc.estado === "pendiente") e.p++;
    else if (inc.estado === "en_proceso") e.ep++;
    else if (inc.estado === "resuelto") e.r++;

    const pv = inc.punto_venta || "Sin especificar";
    const pvE = pvMap.get(pv) || { count: 0, tiempos: [] };
    pvE.count++;

    if (inc.fecha_cierre) {
      const diffMin = (new Date(inc.fecha_cierre).getTime() - new Date(inc.created_at).getTime()) / 60000;
      if (diffMin > 0) {
        tiemposGlobales.push(diffMin);
        e.tiempos.push(diffMin);
        pvE.tiempos.push(diffMin);

        const hours = diffMin / 60;
        if (hours < 1) timeBuckets.lt1h++;
        else if (hours < 6) timeBuckets.h1_6++;
        else if (hours < 24) timeBuckets.h6_24++;
        else if (hours < 72) timeBuckets.d1_3++;
        else timeBuckets.gt3d++;
      }
    }

    agMap.set(ag, e);
    pvMap.set(pv, pvE);

    const created = new Date(inc.created_at);
    const dow = (created.getDay() + 6) % 7;
    dayOfWeek[dow]++;
    const h = created.getHours();
    if (h <= 5) hourBand.madrugada++;
    else if (h <= 11) hourBand.manana++;
    else if (h <= 17) hourBand.tarde++;
    else hourBand.noche++;
  }

  const tiempoPromGlobal = tiemposGlobales.length
    ? tiemposGlobales.reduce((a, b) => a + b, 0) / tiemposGlobales.length
    : 0;
  const tiempoMin = tiemposGlobales.length ? Math.min(...tiemposGlobales) : 0;
  const tiempoMax = tiemposGlobales.length ? Math.max(...tiemposGlobales) : 0;

  // Sin tickets resueltos en el rango no hay tiempos: se muestra "Sin datos" y no "< 1 min"
  const fmtTiempoKpi = (min: number) =>
    tiemposGlobales.length > 0 ? fmtDuracion(Math.round(min)) : "Sin datos";
  const daysWithData = areaData.length;
  const sumCreated = areaData.reduce((s, d) => s + d.trafico, 0);
  const sumResolved = areaData.reduce((s, d) => s + d.conversiones, 0);
  const avgPerDay = daysWithData > 0 ? (sumCreated / daysWithData).toFixed(1) : "0";
  const resolutionRate = sumCreated > 0 ? sumResolved / sumCreated : 0;
  const busiestDay = areaData.reduce(
    (max, d) => (d.trafico > (max?.trafico ?? 0) ? d : max),
    areaData[0]
  );

  // ═══════════════════════════════════════════════════════════
  // HOJA 1: Dashboard (solo KPIs)
  // ═══════════════════════════════════════════════════════════
  const wsDash = wb.addWorksheet("Dashboard", {
    views: [{ showGridLines: false, zoomScale: 90 }],
    properties: { tabColor: { argb: AZUL } },
  });

  wsDash.getColumn(1).width = 2;
  for (let c = 2; c <= 17; c++) wsDash.getColumn(c).width = 12.5;
  wsDash.getColumn(18).width = 2;

  wsDash.mergeCells("B2:Q3");
  const titleCell = wsDash.getCell("B2");
  titleCell.value = "HUB Platform — Reporte de Analítica";
  titleCell.font = { bold: true, size: 24, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
  titleCell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };

  wsDash.mergeCells("B4:Q4");
  const rangeCell = wsDash.getCell("B4");
  rangeCell.value = rangeLabel;
  rangeCell.font = { size: 10, color: { argb: GRAY }, name: "Calibri" };
    if (selectedAgente) rangeCell.font = { bold: true, size: 11, color: { argb: AZUL }, name: "Calibri" };
  rangeCell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };

  // Fila 1: cuántos hay por estado. Fila 2: tasa y tiempos.
  const kpis = [
    { label: "INCIDENTES REPORTADOS", value: totalIncidents, desc: "Total registrados", color: AZUL },
    { label: "ABIERTOS", value: estadoMap.abierto, desc: "Sin responsable todavía", color: BLUE },
    { label: "EN PROCESO", value: estadoMap.en_proceso, desc: "Siendo atendidos", color: AMBER },
    { label: "PENDIENTES", value: estadoMap.pendiente, desc: "En espera (marcados a mano)", color: "FF8B5CF6" },
    { label: "RESUELTOS", value: estadoMap.resuelto, desc: "Cerrados con éxito", color: GREEN },
    { label: "TASA DE RESOLUCIÓN", value: resolutionRate, desc: "Resueltos ÷ creados", color: BLUE, isPct: true },
    { label: "TIEMPO PROMEDIO", value: fmtTiempoKpi(tiempoPromGlobal), desc: "Tickets resueltos", color: BLUE },
    { label: "MÁS RÁPIDO", value: fmtTiempoKpi(tiempoMin), desc: "Menor tiempo", color: GREEN },
    { label: "MÁS LENTO", value: fmtTiempoKpi(tiempoMax), desc: "Mayor tiempo", color: "FFDC2626" },
  ];

  // 5 tarjetas arriba (filas 6-8: estados) y 4 abajo (filas 10-12: tasa y tiempos), cada una de 2 columnas
  const kpiPos = [
    [6, 2], [6, 4], [6, 6], [6, 8], [6, 10],
    [10, 2], [10, 4], [10, 6], [10, 8],
  ];

  kpis.forEach((kpi, i) => {
    const [fila, c1] = kpiPos[i];
    const c2 = c1 + 1;
    const fila1 = i < 5; // las tarjetas de estados (fondo lila)

    wsDash.mergeCells(fila, c1, fila, c2);
    const h = wsDash.getCell(fila, c1);
    h.value = kpi.label;
    h.font = { bold: true, size: 9, color: { argb: "FFFFFFFF" }, name: "Calibri" };
    h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: kpi.color } };
    h.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    Object.assign(h, cellBorder);

    wsDash.mergeCells(fila + 1, c1, fila + 1, c2);
    const v = wsDash.getCell(fila + 1, c1);
    v.value = kpi.isPct ? kpi.value : kpi.value;
    v.numFmt = kpi.isPct ? "0.0%" : typeof kpi.value === "number" ? "#,##0" : "@";
    v.font = {
      bold: true,
      size: typeof kpi.value === "string" || kpi.isPct ? 16 : 22,
      color: { argb: kpi.color },
      name: "Calibri",
    };
    v.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: fila1 ? LIGHT_AZUL : LIGHT_BLUE },
    };
    v.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    Object.assign(v, cellBorder);
    wsDash.getRow(fila + 1).height = 40;

    wsDash.mergeCells(fila + 2, c1, fila + 2, c2);
    const d = wsDash.getCell(fila + 2, c1);
    d.value = kpi.desc;
    d.font = { size: 9, color: { argb: GRAY }, name: "Calibri" };
    d.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: fila1 ? LIGHT_AZUL : LIGHT_BLUE },
    };
    d.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    Object.assign(d, cellBorder);
  });

  // ═══════════════════════════════════════════════════════════
  // HOJA 2: Resumen
  // ═══════════════════════════════════════════════════════════
  const wsRes = wb.addWorksheet("Resumen", {
    views: [{ showGridLines: false, zoomScale: 90 }],
    properties: { tabColor: { argb: "FF3B348B" } },
  });

  wsRes.getColumn(1).width = 2;
  wsRes.getColumn(2).width = 28;
  wsRes.getColumn(3).width = 14;
  wsRes.getColumn(4).width = 14;
  wsRes.getColumn(5).width = 14;
  wsRes.getColumn(6).width = 14;
  wsRes.getColumn(7).width = 3;
  wsRes.getColumn(8).width = 26;
  wsRes.getColumn(9).width = 11;
  wsRes.getColumn(10).width = 11;
  wsRes.getColumn(11).width = 11;
  wsRes.getColumn(12).width = 11;
  wsRes.getColumn(13).width = 14;
  wsRes.getColumn(14).width = 13;

  wsRes.mergeCells("B2:N3");
  const tRes = wsRes.getCell("B2");
  tRes.value = "HUB Platform — Resumen de Datos";
  tRes.font = { bold: true, size: 20, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  tRes.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
  tRes.alignment = { horizontal: "left", vertical: "middle", indent: 1 };

  wsRes.mergeCells("B4:N4");
  wsRes.getCell("B4").value = `${rangeLabel}   (todas las cifras se calculan con fórmulas sobre la hoja Detalle)`;
  wsRes.getCell("B4").font = { size: 10, color: { argb: GRAY }, name: "Calibri" };
    if (selectedAgente) wsRes.getCell("B4").font = { bold: true, size: 11, color: { argb: AZUL }, name: "Calibri" };

  // INDICADORES
  wsRes.mergeCells("B6:F6");
  const indHeader = wsRes.getCell("B6");
  indHeader.value = "INDICADORES";
  indHeader.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  indHeader.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
  indHeader.alignment = { horizontal: "center", vertical: "middle" };

  ["Métrica", "Valor", "Descripción"].forEach((l, i) => {
    const c = wsRes.getCell(7, 2 + i);
    c.value = l;
    Object.assign(c, headerStyle(LIGHT_AZUL));
    c.font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
  });

  const indicadores = [
        { metrica: "Incidentes Reportados", formula: `=COUNTA(Detalle!D6:D${lastRow})`, desc: "Total de incidentes registrados" },
    { metrica: "Abiertos", formula: `=COUNTIF(Detalle!D6:D${lastRow},"abierto")`, desc: "Sin responsable todavía" },
    { metrica: "En Proceso", formula: `=COUNTIF(Detalle!D6:D${lastRow},"en_proceso")`, desc: "Siendo atendidos actualmente" },
    { metrica: "Pendientes", formula: `=COUNTIF(Detalle!D6:D${lastRow},"pendiente")`, desc: "En espera (marcados a mano)" },
    { metrica: "Resueltos", formula: `=COUNTIF(Detalle!D6:D${lastRow},"resuelto")`, desc: "Cerrados exitosamente" },
    {
      metrica: "Técnicos / desarrolladores",
      formula: `=COUNTIFS(H25:H${24 + agMap.size},"<>Sin asignar",H25:H${24 + agMap.size},"<>*(Desarrollo)",H25:H${24 + agMap.size},"<>Área de Desarrollo (sin tomar)",M25:M${24 + agMap.size},">0")&" / "&COUNTIFS(H25:H${24 + agMap.size},"*(Desarrollo)",M25:M${24 + agMap.size},">0")`,
      desc: "Técnicos y desarrolladores que atendieron tickets",
    },
    { metrica: "Resueltos con solución", formula: `=COUNTIFS(Detalle!D6:D${lastRow},"resuelto",Detalle!G6:G${lastRow},"<>")`, desc: "Tickets cerrados con descripción de solución" },
    { metrica: "Tiempo promedio global", formula: `=IFERROR(INT(ROUND(AVERAGE(Detalle!J6:J${lastRow})*60,0)/60)&" h "&MOD(ROUND(AVERAGE(Detalle!J6:J${lastRow})*60,0),60)&" min","—")`, desc: "Promedio de todos los tickets resueltos" },
    { metrica: "Ticket más rápido", formula: `=IFERROR(INT(ROUND(MIN(Detalle!J6:J${lastRow})*60,0)/60)&" h "&MOD(ROUND(MIN(Detalle!J6:J${lastRow})*60,0),60)&" min","—")`, desc: "Menor tiempo de resolución" },
    { metrica: "Ticket más lento", formula: `=IFERROR(INT(ROUND(MAX(Detalle!J6:J${lastRow})*60,0)/60)&" h "&MOD(ROUND(MAX(Detalle!J6:J${lastRow})*60,0),60)&" min","—")`, desc: "Mayor tiempo de resolución" },
  ];

  indicadores.forEach((ind, i) => {
    const r = 8 + i;
    wsRes.getCell(r, 2).value = ind.metrica;
    wsRes.getCell(r, 2).font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
    wsRes.getCell(r, 2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_AZUL } };
    Object.assign(wsRes.getCell(r, 2), cellBorder);

    wsRes.getCell(r, 3).value = { formula: ind.formula };
    wsRes.getCell(r, 3).font = { bold: true, size: 11, color: { argb: DARK }, name: "Calibri" };
    wsRes.getCell(r, 3).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 3), cellBorder);

    wsRes.getCell(r, 4).value = ind.desc;
    wsRes.getCell(r, 4).font = { size: 9, color: { argb: GRAY }, name: "Calibri" };
    Object.assign(wsRes.getCell(r, 4), cellBorder);
    wsRes.mergeCells(r, 4, r, 6);
  });

  // INCIDENTES POR PUNTO DE VENTA
  wsRes.mergeCells("H6:K6");
  const pvH = wsRes.getCell("H6");
  pvH.value = "INCIDENTES POR PUNTO DE VENTA";
  pvH.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  pvH.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
  pvH.alignment = { horizontal: "center", vertical: "middle" };

  ["Punto de Venta", "Cant.", "%", "T. Prom. (h)"].forEach((l, i) => {
    const c = wsRes.getCell(7, 8 + i);
    c.value = l;
    Object.assign(c, headerStyle(LIGHT_AZUL));
    c.font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
  });

  const pvSorted = Array.from(pvMap.entries()).sort((a, b) => b[1].count - a[1].count);
  pvSorted.forEach(([name], i) => {
    const r = 8 + i;
    wsRes.getCell(r, 8).value = name;
    wsRes.getCell(r, 8).font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
    wsRes.getCell(r, 8).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_AZUL } };
    Object.assign(wsRes.getCell(r, 8), cellBorder);

       wsRes.getCell(r, 9).value = { formula: `=COUNTIF(Detalle!C6:C${lastRow},H${r})` }; 
    wsRes.getCell(r, 9).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 9), cellBorder);

    wsRes.getCell(r, 10).value = { formula: `=IFERROR(I${r}/$I$${8 + pvSorted.length},0)` };
    wsRes.getCell(r, 10).numFmt = "0%";
    wsRes.getCell(r, 10).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
    wsRes.getCell(r, 10).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 10), cellBorder);

    wsRes.getCell(r, 11).value = {
           formula: `=IFERROR(AVERAGEIFS(Detalle!J6:J${lastRow},Detalle!C6:C${lastRow},H${r}),"—")`,
    };
    wsRes.getCell(r, 11).numFmt = '0.0 "h"';
    wsRes.getCell(r, 11).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 11), cellBorder);
  });

  const totPvRow = 8 + pvSorted.length;
  wsRes.getCell(totPvRow, 8).value = "TOTAL";
  wsRes.getCell(totPvRow, 8).font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
  wsRes.getCell(totPvRow, 8).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  Object.assign(wsRes.getCell(totPvRow, 8), cellBorder);
  wsRes.getCell(totPvRow, 9).value = { formula: `=SUM(I8:I${totPvRow - 1})` };
  wsRes.getCell(totPvRow, 9).font = { bold: true };
  wsRes.getCell(totPvRow, 9).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  Object.assign(wsRes.getCell(totPvRow, 9), cellBorder);
  wsRes.getCell(totPvRow, 10).value = { formula: `=SUM(J8:J${totPvRow - 1})` };
  wsRes.getCell(totPvRow, 10).numFmt = "0%";
  wsRes.getCell(totPvRow, 10).font = { bold: true };
  wsRes.getCell(totPvRow, 10).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  Object.assign(wsRes.getCell(totPvRow, 10), cellBorder);

  // INCIDENTES POR ESTADO
  wsRes.mergeCells("H15:J15");
  const estH = wsRes.getCell("H15");
  estH.value = "INCIDENTES POR ESTADO";
  estH.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  estH.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
  estH.alignment = { horizontal: "center" };

  ["Estado", "Cant.", "%"].forEach((l, i) => {
    const c = wsRes.getCell(16, 8 + i);
    c.value = l;
    Object.assign(c, headerStyle(LIGHT_AZUL));
    c.font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
  });

  const estados = [
    { name: "Abierto", key: "abierto", color: BLUE },
    { name: "En Proceso", key: "en_proceso", color: AMBER },
    { name: "Pendiente", key: "pendiente", color: "FF8B5CF6" },
    { name: "Resuelto", key: "resuelto", color: GREEN },
  ];
  estados.forEach((e, i) => {
    const r = 17 + i;
    wsRes.getCell(r, 8).value = e.name;
    wsRes.getCell(r, 8).font = { bold: true, size: 10, color: { argb: e.color }, name: "Calibri" };
    wsRes.getCell(r, 8).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_AZUL } };
    Object.assign(wsRes.getCell(r, 8), cellBorder);

       wsRes.getCell(r, 9).value = { formula: `=COUNTIF(Detalle!D6:D${lastRow},"${e.key}")` };
    wsRes.getCell(r, 9).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 9), cellBorder);

    wsRes.getCell(r, 10).value = { formula: `=IFERROR(I${r}/$I$21,0)` };
    wsRes.getCell(r, 10).numFmt = "0%";
    wsRes.getCell(r, 10).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
    wsRes.getCell(r, 10).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 10), cellBorder);
  });

  wsRes.getCell(21, 8).value = "TOTAL";
  wsRes.getCell(21, 8).font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
  wsRes.getCell(21, 8).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  Object.assign(wsRes.getCell(21, 8), cellBorder);
  wsRes.getCell(21, 9).value = { formula: "=SUM(I17:I20)" };
  wsRes.getCell(21, 9).font = { bold: true };
  wsRes.getCell(21, 9).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  Object.assign(wsRes.getCell(21, 9), cellBorder);
  wsRes.getCell(21, 10).value = { formula: "=SUM(J17:J20)" };
  wsRes.getCell(21, 10).numFmt = "0%";
  wsRes.getCell(21, 10).font = { bold: true };
  wsRes.getCell(21, 10).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  Object.assign(wsRes.getCell(21, 10), cellBorder);

  // RESUMEN POR TÉCNICO (una fila más abajo: el cuadro de estados ahora tiene 4 filas)
  wsRes.mergeCells("H23:O23");
  const agH = wsRes.getCell("H23");
  agH.value = "RESUMEN POR TÉCNICO / DESARROLLADOR";
  agH.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  agH.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
  agH.alignment = { horizontal: "center" };

  ["TI / Desarrollo", "Abiert.", "Proceso", "Pend.", "Res.", "Total", "T. Prom.", "T. Prom. (h)"].forEach((l, i) => {
    const c = wsRes.getCell(24, 8 + i);
    c.value = l;
    Object.assign(c, headerStyle(LIGHT_AZUL));
    c.font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
  });

  const agRows = Array.from(agMap.entries()).map(([ag, c]) => ({
    ag,
    a: c.a,
    p: c.p,
    ep: c.ep,
    r: c.r,
    total: c.a + c.p + c.ep + c.r,
  }));

  agRows.sort((a, b) => {
    if (a.ag === "Sin asignar") return -1;
    if (b.ag === "Sin asignar") return 1;
    return b.total - a.total;
  });

  agRows.forEach((row, i) => {
    const r = 25 + i;
    wsRes.getCell(r, 8).value = row.ag;
    // Los desarrolladores en naranja, para distinguirlos de los técnicos
    wsRes.getCell(r, 8).font = { bold: true, size: 10, color: { argb: esDeDesarrollo(row.ag) ? "FFEA580C" : AZUL }, name: "Calibri" };
    wsRes.getCell(r, 8).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_AZUL } };
    Object.assign(wsRes.getCell(r, 8), cellBorder);

    // Columnas I-L: Abiertos, En proceso, Pendientes y Resueltos de ese técnico (o área)
    ["abierto", "en_proceso", "pendiente", "resuelto"].forEach((estado, k) => {
      const cell = wsRes.getCell(r, 9 + k);
      cell.value = { formula: `=COUNTIFS(Detalle!E6:E${lastRow},$H${r},Detalle!D6:D${lastRow},"${estado}")` };
      cell.alignment = { horizontal: "center" };
      Object.assign(cell, cellBorder);
    });

    wsRes.getCell(r, 13).value = { formula: `=SUM(I${r}:L${r})` };
    wsRes.getCell(r, 13).font = { bold: true };
    wsRes.getCell(r, 13).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
    wsRes.getCell(r, 13).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 13), cellBorder);

    wsRes.getCell(r, 14).value = {
      formula: `=IF(O${r}="","—",IFERROR(INT(ROUND(O${r}*60,0)/60)&" h "&MOD(ROUND(O${r}*60,0),60)&" min","—"))`,
    };
    wsRes.getCell(r, 14).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 14), cellBorder);

    wsRes.getCell(r, 15).value = {
      formula: `=IFERROR(AVERAGEIFS(Detalle!J6:J${lastRow},Detalle!E6:E${lastRow},$H${r}),"")`,
    };
    wsRes.getCell(r, 15).numFmt = "0.0";
    wsRes.getCell(r, 15).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
    wsRes.getCell(r, 15).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 15), cellBorder);
  });

  const totAgRow = 25 + agRows.length;
  wsRes.getCell(totAgRow, 8).value = "TOTAL";
  wsRes.getCell(totAgRow, 8).font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
  wsRes.getCell(totAgRow, 8).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  Object.assign(wsRes.getCell(totAgRow, 8), cellBorder);
  ["I", "J", "K", "L", "M"].forEach((col) => {
    const cell = wsRes.getCell(`${col}${totAgRow}`);
    cell.value = { formula: `=SUM(${col}25:${col}${totAgRow - 1})` };
    cell.font = { bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
    cell.alignment = { horizontal: "center" };
    Object.assign(cell, cellBorder);
  });

  // ESTADÍSTICAS DEL PERÍODO
  wsRes.mergeCells("B18:F18");
  const estPerH = wsRes.getCell("B18");
  estPerH.value = "ESTADÍSTICAS DEL PERÍODO";
  estPerH.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  estPerH.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
  estPerH.alignment = { horizontal: "center" };

  ["Métrica", "Valor", "Detalle"].forEach((l, i) => {
    const c = wsRes.getCell(19, 2 + i);
    c.value = l;
    Object.assign(c, headerStyle(LIGHT_AZUL));
    c.font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
  });

  const statsPeriodo = [
    { m: "Días con actividad", v: `${daysWithData} días`, d: "Días con al menos un incidente" },
    { m: "Promedio diario", v: `${avgPerDay} inc./día`, d: "Creados ÷ días con actividad" },
    { m: "Total creados", v: sumCreated, d: "Incidentes abiertos en el rango" },
    { m: "Total resueltos", v: sumResolved, d: "Resueltos de los creados en el rango" },
    { m: "Tasa de resolución", v: resolutionRate, d: "Resueltos ÷ creados", isPct: true },
    {
      m: "Día más activo",
      v: busiestDay ? busiestDay.name : "N/A",
      d: busiestDay ? `${busiestDay.trafico} incidentes ese día` : "",
    },
  ];

  statsPeriodo.forEach((s, i) => {
    const r = 20 + i;
    wsRes.getCell(r, 2).value = s.m;
    wsRes.getCell(r, 2).font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
    wsRes.getCell(r, 2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_AZUL } };
    Object.assign(wsRes.getCell(r, 2), cellBorder);

    wsRes.getCell(r, 3).value = s.v as any;
    if (s.isPct) wsRes.getCell(r, 3).numFmt = "0.0%";
    wsRes.getCell(r, 3).font = { bold: true, size: 11, color: { argb: DARK }, name: "Calibri" };
    wsRes.getCell(r, 3).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 3), cellBorder);

    wsRes.getCell(r, 4).value = s.d;
    wsRes.getCell(r, 4).font = { size: 9, color: { argb: GRAY }, name: "Calibri" };
    Object.assign(wsRes.getCell(r, 4), cellBorder);
    wsRes.mergeCells(r, 4, r, 6);
  });

  // EVOLUCIÓN DIARIA
  wsRes.mergeCells("B27:F27");
  const evoH = wsRes.getCell("B27");
  evoH.value = "EVOLUCIÓN DIARIA";
  evoH.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  evoH.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
  evoH.alignment = { horizontal: "center" };

  ["Fecha", "Creados", "Resueltos", "Netos", "Acumulado"].forEach((l, i) => {
    const c = wsRes.getCell(28, 2 + i);
    c.value = l;
    Object.assign(c, headerStyle(LIGHT_AZUL));
    c.font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
  });

  let running = 0;
  areaData.forEach((d, i) => {
    const r = 29 + i;
    const netos = d.trafico - d.conversiones;
    running += netos;

    wsRes.getCell(r, 2).value = d.name;
    wsRes.getCell(r, 2).font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
    wsRes.getCell(r, 2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_AZUL } };
    Object.assign(wsRes.getCell(r, 2), cellBorder);

    wsRes.getCell(r, 3).value = d.trafico;
    wsRes.getCell(r, 3).numFmt = "#,##0";
    wsRes.getCell(r, 3).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 3), cellBorder);

    wsRes.getCell(r, 4).value = d.conversiones;
    wsRes.getCell(r, 4).numFmt = "#,##0";
    wsRes.getCell(r, 4).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 4), cellBorder);

    wsRes.getCell(r, 5).value = netos;
    wsRes.getCell(r, 5).numFmt = "#,##0;-#,##0;0";
    wsRes.getCell(r, 5).font = {
      color: { argb: netos > 0 ? "FFEF4444" : netos < 0 ? "FF16A34A" : "FF6B7280" },
      name: "Calibri",
    };
    wsRes.getCell(r, 5).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 5), cellBorder);

    wsRes.getCell(r, 6).value = running;
    wsRes.getCell(r, 6).numFmt = "#,##0";
    wsRes.getCell(r, 6).font = { bold: true, color: { argb: AZUL }, name: "Calibri" };
    wsRes.getCell(r, 6).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 6), cellBorder);
  });

  const totEvo = 29 + areaData.length;
  wsRes.getCell(totEvo, 2).value = "TOTAL";
  wsRes.getCell(totEvo, 2).font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
  wsRes.getCell(totEvo, 2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  Object.assign(wsRes.getCell(totEvo, 2), cellBorder);
  wsRes.getCell(totEvo, 3).value = sumCreated;
  wsRes.getCell(totEvo, 3).font = { bold: true };
  wsRes.getCell(totEvo, 3).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  Object.assign(wsRes.getCell(totEvo, 3), cellBorder);
  wsRes.getCell(totEvo, 4).value = sumResolved;
  wsRes.getCell(totEvo, 4).font = { bold: true };
  wsRes.getCell(totEvo, 4).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  Object.assign(wsRes.getCell(totEvo, 4), cellBorder);
  wsRes.getCell(totEvo, 5).value = sumCreated - sumResolved;
  wsRes.getCell(totEvo, 5).font = { bold: true };
  wsRes.getCell(totEvo, 5).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  Object.assign(wsRes.getCell(totEvo, 5), cellBorder);
  wsRes.getCell(totEvo, 6).value = running;
  wsRes.getCell(totEvo, 6).font = { bold: true, color: { argb: AZUL } };
  wsRes.getCell(totEvo, 6).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
  Object.assign(wsRes.getCell(totEvo, 6), cellBorder);

  wsRes.getCell(totEvo + 1, 2).value =
    "Resueltos = tickets creados ese día que ya están resueltos. Netos = creados − resueltos.";
  wsRes.getCell(totEvo + 1, 2).font = { size: 8, color: { argb: "FF9CA3AF" }, name: "Calibri" };
  wsRes.mergeCells(totEvo + 1, 2, totEvo + 1, 6);

  // DISTRIBUCIÓN DE TIEMPOS (debajo del resumen por técnico, sin chocar con él aunque haya muchos técnicos)
  const distRow = Math.max(30, totAgRow + 2);
  wsRes.mergeCells(distRow, 8, distRow, 10);
  const distH = wsRes.getCell(distRow, 8);
  distH.value = "DISTRIBUCIÓN DE TIEMPOS DE RESOLUCIÓN";
  distH.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  distH.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLUE } };
  distH.alignment = { horizontal: "center" };

  ["Rango", "Cant.", "%"].forEach((l, i) => {
    const c = wsRes.getCell(distRow + 1, 8 + i);
    c.value = l;
    Object.assign(c, headerStyle("FFCAEFFF"));
    c.font = { bold: true, size: 10, color: { argb: "FF0287D0" }, name: "Calibri" };
  });

  const buckets = [
    { label: "Menos de 1 h", val: timeBuckets.lt1h },
    { label: "1 h – 6 h", val: timeBuckets.h1_6 },
    { label: "6 h – 24 h", val: timeBuckets.h6_24 },
    { label: "1 – 3 días", val: timeBuckets.d1_3 },
    { label: "Más de 3 días", val: timeBuckets.gt3d },
  ];
  const totalResolvedTime = Object.values(timeBuckets).reduce((a, b) => a + b, 0) || 1;

  buckets.forEach((b, i) => {
    const r = distRow + 2 + i;
    wsRes.getCell(r, 8).value = b.label;
    wsRes.getCell(r, 8).font = { bold: true, size: 10, color: { argb: "FF0287D0" }, name: "Calibri" };
    wsRes.getCell(r, 8).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_BLUE } };
    Object.assign(wsRes.getCell(r, 8), cellBorder);

    wsRes.getCell(r, 9).value = b.val;
    wsRes.getCell(r, 9).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 9), cellBorder);

    wsRes.getCell(r, 10).value = b.val / totalResolvedTime;
    wsRes.getCell(r, 10).numFmt = "0%";
    wsRes.getCell(r, 10).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
    wsRes.getCell(r, 10).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 10), cellBorder);
  });

   // DÍA DE LA SEMANA (empieza después de la evolución diaria para no chocar con ella)
  const dowRow = Math.max(40, totEvo + 3);
  wsRes.mergeCells(dowRow, 2, dowRow, 4);
  const dowH = wsRes.getCell(dowRow, 2);
  dowH.value = "INCIDENTES POR DÍA DE LA SEMANA";
  dowH.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  dowH.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLUE } };
  dowH.alignment = { horizontal: "center" };

  ["Día", "Cant.", "%"].forEach((l, i) => {
    const c = wsRes.getCell(dowRow + 1, 2 + i);
    c.value = l;
    Object.assign(c, headerStyle("FFCAEFFF"));
    c.font = { bold: true, size: 10, color: { argb: "FF0287D0" }, name: "Calibri" };
  });

  const dias = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  const totalDow = dayOfWeek.reduce((a, b) => a + b, 0) || 1;
  dias.forEach((dia, i) => {
    const r = dowRow + 2 + i;
    wsRes.getCell(r, 2).value = dia;
    wsRes.getCell(r, 2).font = { bold: true, size: 10, color: { argb: "FF0287D0" }, name: "Calibri" };
    wsRes.getCell(r, 2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_BLUE } };
    Object.assign(wsRes.getCell(r, 2), cellBorder);

    wsRes.getCell(r, 3).value = dayOfWeek[i];
    wsRes.getCell(r, 3).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 3), cellBorder);

    wsRes.getCell(r, 4).value = dayOfWeek[i] / totalDow;
    wsRes.getCell(r, 4).numFmt = "0%";
    wsRes.getCell(r, 4).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
    wsRes.getCell(r, 4).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 4), cellBorder);
  });

  // FRANJA HORARIA (debajo de la distribución de tiempos)
  const franRow = distRow + 8;
  wsRes.mergeCells(franRow, 8, franRow, 10);
  const franH = wsRes.getCell(franRow, 8);
  franH.value = "INCIDENTES POR FRANJA HORARIA";
  franH.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  franH.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLUE } };
  franH.alignment = { horizontal: "center" };

  ["Franja", "Cant.", "%"].forEach((l, i) => {
    const c = wsRes.getCell(franRow + 1, 8 + i);
    c.value = l;
    Object.assign(c, headerStyle("FFCAEFFF"));
    c.font = { bold: true, size: 10, color: { argb: "FF0287D0" }, name: "Calibri" };
  });

  const franjas = [
    { label: "Madrugada (0–5 h)", val: hourBand.madrugada },
    { label: "Mañana (6–11 h)", val: hourBand.manana },
    { label: "Tarde (12–17 h)", val: hourBand.tarde },
    { label: "Noche (18–23 h)", val: hourBand.noche },
  ];
  const totalFran = Object.values(hourBand).reduce((a, b) => a + b, 0) || 1;

  franjas.forEach((f, i) => {
    const r = franRow + 2 + i;
    wsRes.getCell(r, 8).value = f.label;
    wsRes.getCell(r, 8).font = { bold: true, size: 10, color: { argb: "FF0287D0" }, name: "Calibri" };
    wsRes.getCell(r, 8).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT_BLUE } };
    Object.assign(wsRes.getCell(r, 8), cellBorder);

    wsRes.getCell(r, 9).value = f.val;
    wsRes.getCell(r, 9).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 9), cellBorder);

    wsRes.getCell(r, 10).value = f.val / totalFran;
    wsRes.getCell(r, 10).numFmt = "0%";
    wsRes.getCell(r, 10).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
    wsRes.getCell(r, 10).alignment = { horizontal: "center" };
    Object.assign(wsRes.getCell(r, 10), cellBorder);
  });

  // ═══════════════════════════════════════════════════════════
  // HOJA 3: Detalle
  // ═══════════════════════════════════════════════════════════
  const wsDet = wb.addWorksheet("Detalle", {
    views: [{ state: "frozen", ySplit: 5, showGridLines: false }],
    properties: { tabColor: { argb: BLUE } },
  });

   const detWidths = [16, 22, 24, 14, 22, 40, 40, 20, 20, 12, 18, 14, 30];
  detWidths.forEach((w, i) => (wsDet.getColumn(i + 1).width = w));

    wsDet.mergeCells("A3:M3");  
  const detTitle = wsDet.getCell("A3");
  detTitle.value = "Detalle de Incidentes";
  detTitle.font = { size: 22, color: { argb: BLUE }, name: "Calibri Light" };
  detTitle.alignment = { horizontal: "left", vertical: "middle" };

    wsDet.mergeCells("A4:M4");
  wsDet.getCell("A4").value =
    "Tiempo de resolución:  verde < 30 min  ·  ámbar < 2 h  ·  rojo ≥ 2 h.   Las columnas en gris (J–K) se calculan solas con fórmulas.   " +
    "Use el filtro de la columna Área para ver solo TI o solo Desarrollo.";
  wsDet.getCell("A4").font = { size: 9, color: { argb: GRAY }, name: "Calibri" };

  const detHeaders = [
    "Código del punto", "Nombre", "Punto de Venta", "Estado", "TI / Desarrollo",
    "Descripción", "Solución", "Creado", "Cierre",
    "Tiempo (h)", "Tiempo de Resolución", "Área", "Resuelto por",
  ];

  detHeaders.forEach((h, i) => {
    const cell = wsDet.getCell(5, i + 1);
    cell.value = h;
    Object.assign(cell, headerStyle(AZUL));
    cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  });
  wsDet.getRow(5).height = 22;

  incidents.forEach((inc, i) => {
    const r = 6 + i;
    const isZebra = i % 2 === 1;

    wsDet.getCell(r, 1).value = inc.documento || "";
    wsDet.getCell(r, 2).value = inc.nombre || "";
    wsDet.getCell(r, 3).value = inc.punto_venta || "";
    wsDet.getCell(r, 4).value = inc.estado || "";
    wsDet.getCell(r, 5).value = responsableDe(inc);
    wsDet.getCell(r, 6).value = inc.descripcion || "";
    wsDet.getCell(r, 7).value = inc.solucion || "";
    wsDet.getCell(r, 8).value = new Date(inc.created_at);
    wsDet.getCell(r, 8).numFmt = "dd/mm/yyyy hh:mm";
    wsDet.getCell(r, 9).value = inc.fecha_cierre ? new Date(inc.fecha_cierre) : null;
    if (inc.fecha_cierre) wsDet.getCell(r, 9).numFmt = "dd/mm/yyyy hh:mm";

    wsDet.getCell(r, 10).value = { formula: `=IF(I${r}="","",(I${r}-H${r})*24)` };
    wsDet.getCell(r, 10).numFmt = "0.0";
    wsDet.getCell(r, 10).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F2F2" } };

    wsDet.getCell(r, 11).value = {
      formula: `=IF(I${r}="","No resuelto",INT(ROUND(J${r}*60,0)/60)&" h "&MOD(ROUND(J${r}*60,0),60)&" min")`,
    };
    wsDet.getCell(r, 11).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F2F2" } };

    // Área (TI o Desarrollo) y quién lo resolvió ("Área de Desarrollo: [nombre]" si fue un desarrollador)
    wsDet.getCell(r, 12).value = inc.area ?? "TI";
    wsDet.getCell(r, 13).value = resueltoPorLegible(inc.resuelto_por) || (inc.estado === "resuelto" ? "—" : "");

        for (let c = 1; c <= 13; c++) {
      const cell = wsDet.getCell(r, c);
      cell.font = { size: 10, color: { argb: "FF404040" }, name: "Calibri" };
      cell.alignment = {
        horizontal: c >= 8 ? "center" : "left",
        vertical: "middle",
        wrapText: c === 6 || c === 7,
      };
      Object.assign(cell, cellBorder);
      if (isZebra && (c <= 9 || c >= 12)) cell.fill = zebraFill;
    }

    // El desarrollador en naranja también en la columna TI / Desarrollo
    if (esDeDesarrollo(responsableDe(inc))) {
      wsDet.getCell(r, 5).font = { bold: true, size: 10, color: { argb: "FFEA580C" }, name: "Calibri" };
    }

    // Área en color: azul TI, naranja Desarrollo
    const areaCell = wsDet.getCell(r, 12);
    areaCell.font = {
      bold: true,
      size: 10,
      color: { argb: inc.area === "Desarrollo" ? "FFEA580C" : AZUL },
      name: "Calibri",
    };
    areaCell.alignment = { horizontal: "center", vertical: "middle" };

    const estadoCell = wsDet.getCell(r, 4);
    if (inc.estado === "abierto") {
      estadoCell.font = { bold: true, size: 10, color: { argb: "FF0287D0" }, name: "Calibri" };
      estadoCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFCAEFFF" } };
    } else if (inc.estado === "pendiente") {
      estadoCell.font = { bold: true, size: 10, color: { argb: "FF7C3AED" }, name: "Calibri" };
      estadoCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEDE9FE" } };
    } else if (inc.estado === "en_proceso") {
      estadoCell.font = { bold: true, size: 10, color: { argb: "FF6D28D9" }, name: "Calibri" };
      estadoCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEDE4FD" } };
    } else if (inc.estado === "resuelto") {
      estadoCell.font = { bold: true, size: 10, color: { argb: "FF15803D" }, name: "Calibri" };
      estadoCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDCFCE7" } };
    }
  });

  if (incidents.length > 0) {
    wsDet.autoFilter = {
      from: { row: 5, column: 1 },
            to: { row: 5 + incidents.length, column: 13 },
    };
  }

  // Guardar Excel
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `analitica_hub${rangeSuffix}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─────────────────────────────────────────────────────────────
// EXPORTAR PDF — Informe profesional de analítica
// ─────────────────────────────────────────────────────────────

async function handleExportPDF(
  appliedRange: { start: string; end: string } | null,
  filter: FilterPreset,
  areaData: AreaDataPoint[],
  selectedAgente?: string,
  areaFiltro: AreaFiltro = "todas"
) {
  const { default: jsPDF } = await import("jspdf");

  // ── 1. Traer datos ──
  const effectiveRange = appliedRange || getDateRange(filter);
  let incidents: IncidentExport[] = [];
  try {
    incidents = await obtenerTicketsExportacion<IncidentExport>({ start: effectiveRange.start, end: effectiveRange.end });
    if (selectedAgente) incidents = incidents.filter((inc) => inc.agente === selectedAgente);
    if (areaFiltro !== "todas") incidents = incidents.filter((inc) => (inc.area ?? "TI") === areaFiltro);
  } catch (err) {
    logger.warn("PDF export fetch failed", { error: (err as Error).message });
  }

  // ── 2. Cálculos ──
  const total = incidents.length;
  const estadoMap = { abierto: 0, pendiente: 0, en_proceso: 0, resuelto: 0 };
  const agMap = new Map<string, { a: number; p: number; ep: number; r: number; tiempos: number[] }>();
  const pvMap = new Map<string, number>();
  // Quién resolvió (técnico o "Área de Desarrollo: [nombre]") y cuántos por área
  const resueltoPorMap = new Map<string, number>();
  const porArea = { TI: 0, Desarrollo: 0 };
  const tiempos: number[] = [];

  for (const inc of incidents) {
    if (inc.estado === "abierto") estadoMap.abierto++;
    else if (inc.estado === "pendiente") estadoMap.pendiente++;
    else if (inc.estado === "en_proceso") estadoMap.en_proceso++;
    else if (inc.estado === "resuelto") estadoMap.resuelto++;

    // Técnico, o el desarrollador que tomó el caso marcado "(Desarrollo)"
    const ag = responsableDe(inc);
    const e = agMap.get(ag) || { a: 0, p: 0, ep: 0, r: 0, tiempos: [] };
    if (inc.estado === "abierto") e.a++;
    else if (inc.estado === "pendiente") e.p++;
    else if (inc.estado === "en_proceso") e.ep++;
    else if (inc.estado === "resuelto") e.r++;

    porArea[inc.area === "Desarrollo" ? "Desarrollo" : "TI"]++;
    if (inc.estado === "resuelto") {
      const quien = resueltoPorLegible(inc.resuelto_por) || "Sin registro";
      resueltoPorMap.set(quien, (resueltoPorMap.get(quien) ?? 0) + 1);
    }

    if (inc.fecha_cierre) {
      const diff = (new Date(inc.fecha_cierre).getTime() - new Date(inc.created_at).getTime()) / 60000;
      if (diff > 0) {
        tiempos.push(diff);
        e.tiempos.push(diff);
      }
    }
    agMap.set(ag, e);

    const pv = inc.punto_venta || "Sin especificar";
    pvMap.set(pv, (pvMap.get(pv) || 0) + 1);
  }

  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
  const tiempoProm = tiempos.length ? tiempos.reduce((a, b) => a + b, 0) / tiempos.length : 0;
  const tiempoMin = tiempos.length ? Math.min(...tiempos) : 0;
  const tiempoMax = tiempos.length ? Math.max(...tiempos) : 0;
    const hayResueltos = tiempos.length > 0;
  const fmtT = (min: number) => (hayResueltos ? fmtDuracion(Math.round(min)) : "Sin tickets resueltos");
  // Técnicos reales (sin contar "Sin asignar" ni el área) y desarrolladores que tomaron o resolvieron tickets
  const agentesReales = [...agMap.keys()].filter((a) => a !== "Sin asignar" && !esDeDesarrollo(a)).length;
  const desarrolladores = new Set(
    incidents
      .flatMap((i) => [
        i.area === "Desarrollo" ? i.atendido_por_nombre : null,
        i.resuelto_por?.startsWith("Área de Desarrollo: ") ? i.resuelto_por.slice("Área de Desarrollo: ".length) : null,
      ])
      .filter((n): n is string => !!n)
  ).size;
  const resueltosConSolucion = incidents.filter((i) => i.estado === "resuelto" && i.solucion).length;

  const daysWithData = areaData.length;
  const sumCreated = areaData.reduce((s, d) => s + d.trafico, 0);
  const sumResolved = areaData.reduce((s, d) => s + d.conversiones, 0);
  const avgPerDay = daysWithData > 0 ? (sumCreated / daysWithData).toFixed(1) : "0";
  const busiestDay = areaData.reduce((max, d) => (d.trafico > (max?.trafico ?? 0) ? d : max), areaData[0]);

  const pvSorted = Array.from(pvMap.entries()).sort((a, b) => b[1] - a[1]);
  const agRows = Array.from(agMap.entries())
    .map(([ag, c]) => ({
      ag,
      a: c.a,
      p: c.p,
      ep: c.ep,
      r: c.r,
      total: c.a + c.p + c.ep + c.r,
      prom: c.tiempos.length ? c.tiempos.reduce((a, b) => a + b, 0) / c.tiempos.length : null,
    }))
    .sort((a, b) => {
      if (a.ag === "Sin asignar") return -1;
      if (b.ag === "Sin asignar") return 1;
      return b.total - a.total;
    });

  // ── 3. Generar PDF ──
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 18;
  const contentW = pageW - margin * 2;
  let y = 20;

  const checkPage = (needed = 12) => {
    if (y + needed > 280) {
      doc.addPage();
      y = 20;
    }
  };

  // reservar = espacio que necesita lo que viene justo después (p. ej. una tabla),
  // para que el título no quede solo al final de una página
  const title = (text: string, reservar = 0) => {
    checkPage(14 + reservar);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(37, 32, 126);
    doc.text(text, margin, y);
    y += 7;
  };

  const body = (text: string) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(40, 40, 40);
    const lines = doc.splitTextToSize(text, contentW);
    checkPage(lines.length * 5 + 4);
    doc.text(lines, margin, y);
    y += lines.length * 5 + 3;
  };

  const small = (text: string) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(100, 100, 100);
    const lines = doc.splitTextToSize(text, contentW);
    checkPage(lines.length * 4.5 + 3);
    doc.text(lines, margin, y);
    y += lines.length * 4.5 + 2;
  };

  // Tabla con encabezado azul y filas alternas. Si no cabe, pasa a la página
  // siguiente y repite el encabezado; nunca deja el encabezado solo al final.
  const ALTO_ENCABEZADO = 7;
  const ALTO_FILA = 6.5;
  const tabla = (opciones: {
    columnas: { titulo: string; ancho: number }[]; // ancho = fracción de contentW
    filas: string[][];
    fontSize?: number;
    padding?: number;
    negrita?: number[]; // columnas en negrita
    total?: string[]; // fila TOTAL gris al final
    espacioDespues?: number;
  }) => {
    const { columnas, filas, fontSize = 9, padding = 2, negrita = [], total, espacioDespues = 4 } = opciones;

    const encabezado = () => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(fontSize);
      doc.setFillColor(37, 32, 126);
      doc.setTextColor(255, 255, 255);
      // Primero el fondo completo y luego los textos: en jsPDF el color del
      // texto cambia el de relleno, y los rectángulos siguientes saldrían blancos
      doc.rect(margin, y, contentW, ALTO_ENCABEZADO, "F");
      let x = margin;
      columnas.forEach((col) => {
        doc.text(col.titulo, x + padding, y + 5);
        x += contentW * col.ancho;
      });
      y += ALTO_ENCABEZADO;
    };

    const fila = (valores: string[], fondo: [number, number, number] | null, todoNegrita: boolean) => {
      // Si la fila no cabe: página nueva y se repite el encabezado
      if (y + ALTO_FILA > 280) {
        doc.addPage();
        y = 20;
        encabezado();
      }
      if (fondo) {
        doc.setFillColor(...fondo);
        doc.rect(margin, y, contentW, ALTO_FILA, "F");
      }
      doc.setFontSize(fontSize);
      doc.setTextColor(40, 40, 40);
      let x = margin;
      valores.forEach((v, j) => {
        doc.setFont("helvetica", todoNegrita || negrita.includes(j) ? "bold" : "normal");
        doc.text(v, x + padding, y + 4.5);
        x += contentW * columnas[j].ancho;
      });
      y += ALTO_FILA;
    };

    // El encabezado arranca solo si caben él y al menos 2 filas
    checkPage(ALTO_ENCABEZADO + ALTO_FILA * Math.min(2, filas.length || 1));
    encabezado();
    filas.forEach((valores, i) => fila(valores, i % 2 === 0 ? [238, 237, 248] : null, false));
    if (total) fila(total, [242, 242, 242], true);
    y += espacioDespues;
  };

  // Espacio para un título + el encabezado y 2 filas de su tabla
  const RESERVA_TABLA = ALTO_ENCABEZADO + ALTO_FILA * 2;

    // Pie de página + guardar (se usa al final y también cuando no hay datos)
  const finalizar = () => {
    y += 6;
    doc.setDrawColor(200, 200, 200);
    doc.line(margin, y, pageW - margin, y);
    y += 6;
    small(
      `Informe generado a partir de los datos del período ${formatDateRange(effectiveRange.start, effectiveRange.end)}. Fuente: HUB Platform.`
    );
    doc.save(`informe_analitica_hub_${effectiveRange.start}_${effectiveRange.end}.pdf`);
  };

  // ── Portada / Encabezado ──
  doc.setFillColor(37, 32, 126);
  doc.rect(0, 0, pageW, 28, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text("Informe de Analítica — HUB Platform", margin, 12);
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text(
    `Período: ${formatDateRange(effectiveRange.start, effectiveRange.end)}`,
    margin,
    19
  );
  doc.text(
    `Generado: ${new Date().toLocaleDateString("es-CO", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })}`,
    margin,
    24
  );

  y = 38;

    // Aviso cuando el informe está filtrado por área
  if (areaFiltro !== "todas") {
    doc.setFillColor(255, 237, 213);
    doc.setDrawColor(234, 88, 12);
    doc.setLineWidth(0.5);
    doc.rect(margin, y, contentW, 13, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(194, 65, 12);
    doc.text(`FILTRO APLICADO: ${AREA_LABEL[areaFiltro]}`, margin + 3, y + 5.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(60, 60, 60);
    doc.text(
      areaFiltro === "Desarrollo"
        ? "Solo tickets que tiene o resolvió el Área de Desarrollo."
        : "Solo tickets de soporte TI (no incluye los que tiene o resolvió Desarrollo).",
      margin + 3,
      y + 10.5
    );
    y += 19;
  }

  // Aviso cuando el informe está filtrado por un técnico
  if (selectedAgente) {
    doc.setFillColor(238, 237, 248);
    doc.setDrawColor(37, 32, 126);
    doc.setLineWidth(0.5);
    doc.rect(margin, y, contentW, 13, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(37, 32, 126);
    doc.text(`FILTRO APLICADO: Técnico — ${selectedAgente}`, margin + 3, y + 5.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(60, 60, 60);
    doc.text("Este informe solo incluye los tickets atendidos por este técnico.", margin + 3, y + 10.5);
    y += 19;
  }

  // ── 1. Resumen Ejecutivo ──
  title("1. Resumen Ejecutivo");
    if (total === 0) {
    body("Durante el período seleccionado no se registraron incidentes, por lo que no hay métricas, distribuciones ni recomendaciones que mostrar.");
    finalizar();
    return;
  }
  body(
    `Durante el período analizado se registraron ${total} incidentes en la plataforma HUB, de los cuales ${estadoMap.resuelto} fueron resueltos (${pct(estadoMap.resuelto)}%), ${estadoMap.en_proceso} están en proceso (${pct(estadoMap.en_proceso)}%), ${estadoMap.pendiente} están en espera como pendientes (${pct(estadoMap.pendiente)}%) y ${estadoMap.abierto} siguen abiertos, sin responsable todavía (${pct(estadoMap.abierto)}%). Se contó con la participación de ${agentesReales} ${agentesReales === 1 ? "técnico" : "técnicos"}${desarrolladores > 0 ? ` y ${desarrolladores} ${desarrolladores === 1 ? "desarrollador" : "desarrolladores"} del Área de Desarrollo` : ""}.`
  );
   body(
    `${hayResueltos
      ? `El tiempo promedio global de resolución fue de ${fmtT(tiempoProm)}, con un ticket más rápido resuelto en ${fmtT(tiempoMin)} y uno más lento que tomó ${fmtT(tiempoMax)}.`
      : "En el período no hay tickets resueltos, por lo que no se pueden calcular tiempos de resolución."} La actividad se concentró en ${daysWithData} días, con un promedio de ${avgPerDay} incidentes diarios${busiestDay ? `, siendo el ${busiestDay.name} el día más activo con ${busiestDay.trafico} incidentes reportados` : ""}.`
  );

  // ── 2. Métricas Generales ──
  title("2. Métricas Generales del Período", RESERVA_TABLA);
  const metricsRows = [
    ["Incidentes reportados", String(total)],
    ["Abiertos (sin responsable)", `${estadoMap.abierto} (${pct(estadoMap.abierto)}%)`],
    ["En proceso", `${estadoMap.en_proceso} (${pct(estadoMap.en_proceso)}%)`],
    ["Pendientes (en espera)", `${estadoMap.pendiente} (${pct(estadoMap.pendiente)}%)`],
    ["Resueltos", `${estadoMap.resuelto} (${pct(estadoMap.resuelto)}%)`],
       ["Técnicos que atendieron", String(agentesReales)],
    ["Desarrolladores que atendieron", String(desarrolladores)],
    ["Área TI / Área de Desarrollo", `${porArea.TI} / ${porArea.Desarrollo}`],
    ["Resueltos con solución documentada", `${resueltosConSolucion} (${estadoMap.resuelto ? Math.round((resueltosConSolucion / estadoMap.resuelto) * 100) : 0}% de los resueltos)`],
       ["Tiempo promedio global", fmtT(tiempoProm)],
    ["Ticket más rápido", fmtT(tiempoMin)],
    ["Ticket más lento", fmtT(tiempoMax)],
    ["Días con actividad", `${daysWithData} días`],
    ["Promedio diario", `${avgPerDay} incidentes/día`],
    ["Tasa de resolución", `${pct(estadoMap.resuelto)}%`],
  ];

  tabla({
    columnas: [
      { titulo: "Métrica", ancho: 0.55 },
      { titulo: "Valor", ancho: 0.45 },
    ],
    filas: metricsRows,
    negrita: [1],
  });

  // ── 3. Punto de Venta ──
  title("3. Distribución por Punto de Venta", RESERVA_TABLA);
  tabla({
    columnas: [
      { titulo: "Punto de Venta", ancho: 0.5 },
      { titulo: "Cantidad", ancho: 0.25 },
      { titulo: "%", ancho: 0.25 },
    ],
    filas: pvSorted.map(([name, count]) => [name, String(count), `${pct(count)}%`]),
    total: ["TOTAL", String(total), "100%"],
    espacioDespues: 3.5,
  });

  if (pvSorted[0] && pct(pvSorted[0][1]) >= 50) {
        small(
      `Observación: el ${pct(pvSorted[0][1])}% de los incidentes se concentra en "${pvSorted[0][0]}". Conviene revisar qué está ocurriendo en ese punto.`
    );
  }

  // ── 4. Por Estado ──
  title("4. Distribución por Estado", RESERVA_TABLA);
  const estados: [string, number][] = [
    ["Abierto", estadoMap.abierto],
    ["En Proceso", estadoMap.en_proceso],
    ["Pendiente", estadoMap.pendiente],
    ["Resuelto", estadoMap.resuelto],
  ];
  tabla({
    columnas: [
      { titulo: "Estado", ancho: 0.5 },
      { titulo: "Cantidad", ancho: 0.25 },
      { titulo: "%", ancho: 0.25 },
    ],
    filas: estados.map(([name, count]) => [name, String(count), `${pct(count)}%`]),
    espacioDespues: 6,
  });

  // ── 5. Por Agente ──
  title("5. Resumen por Técnico / Desarrollador", RESERVA_TABLA);
  const cols = [0.28, 0.1, 0.11, 0.1, 0.1, 0.11, 0.2];
  tabla({
    columnas: ["TI / Desarrollo", "Abiert.", "Proceso", "Pend.", "Res.", "Total", "T. Promedio"].map((titulo, i) => ({ titulo, ancho: cols[i] })),
    filas: agRows.map((row) => [
      row.ag,
      String(row.a),
      String(row.ep),
      String(row.p),
      String(row.r),
      String(row.total),
      row.prom !== null ? fmtDuracion(Math.round(row.prom)) : "—",
    ]),
    fontSize: 8,
    padding: 1.5,
  });

  // Análisis de agentes
  const mejorAgente = agRows
    .filter((a) => a.ag !== "Sin asignar" && a.prom !== null)
    .sort((a, b) => (a.prom! - b.prom!))[0];
  const sinAsignar = agRows.find((a) => a.ag === "Sin asignar");

  const tecnicosConTiempo = agRows.filter((a) => a.ag !== "Sin asignar" && a.prom !== null).length;
  if (mejorAgente && tecnicosConTiempo >= 2) {
    body(
      `Análisis: ${mejorAgente.ag} presenta el mejor tiempo promedio de resolución (${fmtDuracion(Math.round(mejorAgente.prom!))}), atendiendo ${mejorAgente.total} incidentes.`
    );
  }

  if (sinAsignar) {
    const esLaMayor = agRows.every((a) => a.total <= sinAsignar.total);
    body(
      `${esLaMayor ? "Sin asignar concentra la mayor carga" : "Hay incidentes sin técnico asignado"} (${sinAsignar.total} incidentes, ${pct(sinAsignar.total)}%), incluyendo ${sinAsignar.a} abiertos, ${sinAsignar.p} pendientes y ${sinAsignar.ep} en proceso${sinAsignar.prom !== null ? `, con un tiempo promedio de ${fmtDuracion(Math.round(sinAsignar.prom))}` : ""}.`
    );
  }

  // Quién resolvió los tickets (si lo cerró un desarrollador: "Área de Desarrollo: [nombre]")
  const resueltoPorRows = Array.from(resueltoPorMap.entries()).sort((a, b) => b[1] - a[1]);
  if (resueltoPorRows.length > 0) {
    body("Tickets resueltos por persona:");
    tabla({
      columnas: [
        { titulo: "Resuelto por", ancho: 0.6 },
        { titulo: "Cantidad", ancho: 0.2 },
        { titulo: "% de resueltos", ancho: 0.2 },
      ],
      filas: resueltoPorRows.map(([nombre, n]) => [
        nombre,
        String(n),
        `${estadoMap.resuelto ? Math.round((n / estadoMap.resuelto) * 100) : 0}%`,
      ]),
      fontSize: 8,
      padding: 1.5,
      espacioDespues: 6,
    });
  }

  // ── 6. Evolución Diaria ──
  title("6. Evolución Diaria", areaData.length > 0 ? RESERVA_TABLA : 0);
  if (areaData.length > 0) {
    const evoCols = [0.25, 0.18, 0.18, 0.18, 0.21];
    let running = 0;
    tabla({
      columnas: ["Fecha", "Creados", "Resueltos", "Netos", "Acumulado"].map((titulo, i) => ({ titulo, ancho: evoCols[i] })),
      filas: areaData.map((d) => {
        const netos = d.trafico - d.conversiones;
        running += netos;
        return [d.name, String(d.trafico), String(d.conversiones), String(netos), String(running)];
      }),
      fontSize: 8,
      padding: 1.5,
    });

    body(
      `El acumulado neto final del período es de ${sumCreated - sumResolved} incidentes (${sumCreated} creados – ${sumResolved} resueltos).`
    );
  }

      // ── 7. Análisis de Tiempos ──
  title("7. Análisis de Tiempos de Resolución");
  body(
    hayResueltos
      ? `Ticket más rápido: ${fmtT(tiempoMin)}. Ticket más lento: ${fmtT(tiempoMax)}. Tiempo promedio global: ${fmtT(tiempoProm)}.`
      : "En el período no hay tickets resueltos, por lo que no se pueden analizar tiempos de resolución."
  );

  // Comparación real: sin asignar vs. atendidos por técnicos
  const tiemposTecnicos = [...agMap.entries()]
    .filter(([ag]) => ag !== "Sin asignar")
    .flatMap(([, c]) => c.tiempos);
  const promTecnicos = tiemposTecnicos.length
    ? tiemposTecnicos.reduce((a, b) => a + b, 0) / tiemposTecnicos.length
    : null;
  const promSinAsignar = sinAsignar?.prom ?? null;

  if (promSinAsignar !== null && promTecnicos !== null) {
    const diff = promSinAsignar - promTecnicos;
    body(
      Math.abs(diff) < 1
        ? `Los tickets sin técnico asignado y los atendidos por técnicos tienen un tiempo promedio similar (${fmtT(promTecnicos)}).`
        : diff > 0
          ? `Los tickets sin técnico asignado tardan más en resolverse (${fmtT(promSinAsignar)} en promedio) que los atendidos por técnicos (${fmtT(promTecnicos)}).`
          : `Los tickets atendidos por técnicos tardan más en promedio (${fmtT(promTecnicos)}) que los que no tienen técnico asignado (${fmtT(promSinAsignar)}).`
    );
  }

  // ── 8. Alertas y Recomendaciones ──
  title("8. Alertas y Recomendaciones");

  if (pvSorted[0] && pct(pvSorted[0][1]) >= 50) {
      body(
      `• Alta concentración en "${pvSorted[0][0]}" (${pct(pvSorted[0][1])}%): se recomienda revisar las causas de los reportes en ese punto.`
    );
  }
    const sinCerrar = estadoMap.abierto + estadoMap.pendiente + estadoMap.en_proceso;
  if (sinCerrar > 0) {
    body(
      `• Tasa de resolución del ${pct(estadoMap.resuelto)}%: quedan ${sinCerrar} sin cerrar (${estadoMap.abierto} abiertos sin responsable, ${estadoMap.en_proceso} en proceso y ${estadoMap.pendiente} pendientes). Se sugiere asignar primero los abiertos y hacer seguimiento a los demás.`
    );
  }
  if (sinAsignar && sinAsignar.total > total * 0.3) {
    body(
      `• Incidentes sin asignar (${sinAsignar.total} de ${total}): El ${pct(sinAsignar.total)}% de los incidentes no tienen técnico asignado, lo que impacta directamente en los tiempos de resolución. Se recomienda implementar un flujo de asignación automática o manual oportuna.`
    );
  }
  if (estadoMap.resuelto > 0) {
    const pctDoc = Math.round((resueltosConSolucion / estadoMap.resuelto) * 100);
    body(
      pctDoc >= 80
        ? `• Documentación de soluciones: el ${pctDoc}% de los tickets resueltos tiene descripción de la solución, lo cual es positivo para la trazabilidad.`
        : `• Documentación de soluciones: solo el ${pctDoc}% de los tickets resueltos tiene descripción de la solución. Se recomienda documentar la solución al cerrar cada ticket.`
    );
  }

  // ── 9. Conclusión ──
  title("9. Conclusión");
    const netoFinal = sumCreated - sumResolved;
  const concentra = !!pvSorted[0] && pct(pvSorted[0][1]) >= 50;
  const muchosSinAsignar = !!sinAsignar && sinAsignar.total > total * 0.3;
  body(
    `El período analizado muestra un volumen de ${total} incidentes con una tasa de resolución del ${pct(estadoMap.resuelto)}%. ` +
      (concentra ? `La operación se concentra en "${pvSorted[0][0]}" (${pct(pvSorted[0][1])}%). ` : "") +
      (netoFinal > 0
        ? `El acumulado neto de ${netoFinal} incidentes sin resolver al cierre del período${muchosSinAsignar ? `, junto con el alto porcentaje de incidentes sin asignar (${pct(sinAsignar!.total)}%)` : ""}, representa el principal riesgo operativo. Se recomienda enfocar esfuerzos en la asignación oportuna de incidentes, la revisión de los puntos con más reportes y el seguimiento a los tiempos de resolución.`
        : `Todos los incidentes del período fueron resueltos.${concentra ? " Se recomienda revisar las causas de los reportes en el punto con mayor concentración." : ""}`)
  );

   finalizar(); 
}
// ─────────────────────────────────────────────────────────────
// Componente
// ─────────────────────────────────────────────────────────────

export default memo(function AnalyticsFilters(props: AnalyticsFiltersProps) {
  const {
    filter,
    showDatePicker,
    startDate,
    endDate,
    metrics,
    areaData,
    donutData,
    appliedRange,
    onFilterChange,
    onStartChange,
    onEndChange,
    onApplyRange,
    onCancelRange,
    selectedAgente,
  } = props;

  const [exportingPdf, setExportingPdf] = useState(false);
  // Área para el Excel y el PDF (la pantalla no cambia)
  const [areaFiltro, setAreaFiltro] = useState<AreaFiltro>("todas");

  const presets: { key: FilterPreset; label: string }[] = [
    { key: "today", label: "Hoy" },
    { key: "week", label: "Esta Semana" },
    { key: "month", label: "Este Mes" },
    { key: "30d", label: "Últimos 30 Días" },
    { key: "custom", label: "Rango" },
  ];

  const onExportPdf = async () => {
    setExportingPdf(true);
    try {
      await handleExportPDF(appliedRange, filter, areaData, selectedAgente, areaFiltro);
    } catch (err) {
      console.error("Error generando PDF", err);
      alert("No se pudo generar el PDF. Revisa la consola.");
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="relative">
      <div className="flex gap-3 items-center flex-wrap">
        <div className="flex items-center h-11 bg-[#E9E6FF] rounded-xl p-[3px]">
          {presets.map((p) => (
            <button
              key={p.key}
              onClick={() => onFilterChange(p.key)}
              className={`h-[38px] rounded-[10px] border-none cursor-pointer font-inter text-[13px] font-semibold transition-all duration-150 px-3 ${
                filter === p.key
                  ? "bg-white text-[#25207E] shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
                  : "bg-transparent text-gray-500"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <select
          value={areaFiltro}
          onChange={(e) => setAreaFiltro(e.target.value as AreaFiltro)}
          title="Área que se incluye en el Excel y el PDF"
          aria-label="Área para el Excel y el PDF"
          className="h-11 px-3 rounded-[10px] border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-[13px] font-semibold font-inter text-gray-700 dark:text-gray-200 cursor-pointer"
        >
          <option value="todas">Excel/PDF: Todas las áreas</option>
          <option value="TI">Excel/PDF: Área TI</option>
          <option value="Desarrollo">Excel/PDF: Área de Desarrollo</option>
        </select>

        <button
          onClick={() => handleExport(metrics, areaData, donutData, appliedRange, filter, selectedAgente, areaFiltro)}
          className="flex items-center gap-2 h-11 px-[18px] bg-[#25207E] border-none rounded-[10px] cursor-pointer font-inter text-[13px] font-semibold text-white shadow-[0_4px_12px_rgba(37,32,126,0.2)]"
        >
          <Download size={16} strokeWidth={2.5} />
          Exportar Excel
        </button>

        <button
          onClick={onExportPdf}
          disabled={exportingPdf}
          className="flex items-center gap-2 h-11 px-[18px] bg-[#EF4444] border-none rounded-[10px] cursor-pointer font-inter text-[13px] font-semibold text-white shadow-[0_4px_12px_rgba(239,68,68,0.2)] disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {exportingPdf ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <FileText size={16} strokeWidth={2.5} />
          )}
          {exportingPdf ? "Generando..." : "Exportar PDF"}
        </button>
      </div>

      {showDatePicker && (
        <div className="absolute top-14 right-0 z-50">
          <DateRangePicker
            startDate={startDate}
            endDate={endDate}
            onStartChange={onStartChange}
            onEndChange={onEndChange}
            onApply={onApplyRange}
            onCancel={onCancelRange}
          />
        </div>
      )}
    </div>
  );
});