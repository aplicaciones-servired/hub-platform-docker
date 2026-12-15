import { api } from "./api";
import { formatTicketId } from "./utils";
import { getCategoriaLabel, CATEGORIAS, GRUPOS } from "./categorias";
import type { Incident } from "@hub/shared/types/incident";

// Un mensaje del chat tal como lo devuelve GET /incidents/:id/mensajes (el admin también ve las notas internas)
interface MensajeChat {
  tipo: "solicitud" | "mensaje" | "nota_interna" | "solucion" | "observacion" | "aviso";
  autor: string;
  lado: "punto" | "equipo";
  interno: boolean;
  requiere_respuesta: boolean;
  texto: string;
  imagenes: string[];
  fecha: string;
  editado: boolean;
}

const AZUL = "FF25207E";

// Cómo se llama cada tipo de mensaje en el Excel
function tipoLegible(m: MensajeChat): string {
  if (m.tipo === "solicitud") return "Reporte del punto";
  if (m.tipo === "nota_interna") return "Nota interna";
  if (m.tipo === "solucion") return "Solución";
  if (m.tipo === "aviso") return "Aviso";
  if (m.tipo === "observacion") return "Seguimiento";
  if (m.requiere_respuesta) return "Pide respuesta";
  return m.lado === "punto" ? "Respuesta del punto" : "Mensaje";
}

function fechaHora(d?: string | null): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("es-CO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "America/Bogota",
  });
}

function duracion(desde: string, hasta?: string | null): string {
  if (!hasta) return "—";
  const min = Math.max(0, Math.round((new Date(hasta).getTime() - new Date(desde).getTime()) / 60000));
  const dias = Math.floor(min / 1440);
  const horas = Math.floor((min % 1440) / 60);
  const minutos = min % 60;
  if (dias > 0) return `${dias} d ${horas} h ${minutos} min`;
  if (horas > 0) return `${horas} h ${minutos} min`;
  return `${minutos} min`;
}

/**
 * Descarga un Excel con el seguimiento completo de UN ticket resuelto (solo lo usa el admin).
 * Hoja "Ticket": los datos del ticket. Hoja "Seguimiento": todos los mensajes en orden, con las notas internas.
 */
export async function exportarSeguimiento(incident: Incident): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const { mensajes } = await api.get<{ mensajes: MensajeChat[] }>(`/incidents/${incident.id}/mensajes`);

  const codigo = formatTicketId(incident.id);
  const grupo = GRUPOS.find((g) => g.id === CATEGORIAS.find((c) => c.codigo === incident.categoria)?.grupo)?.label ?? "—";
  const borde = {
    top: { style: "thin" as const, color: { argb: "FFE5E7EB" } },
    bottom: { style: "thin" as const, color: { argb: "FFE5E7EB" } },
    left: { style: "thin" as const, color: { argb: "FFE5E7EB" } },
    right: { style: "thin" as const, color: { argb: "FFE5E7EB" } },
  };

  const wb = new ExcelJS.Workbook();
  wb.creator = "HUB Platform";
  wb.created = new Date();

  // ── Hoja 1: Ticket ──
  const wsT = wb.addWorksheet("Ticket", { views: [{ showGridLines: false }] });
  wsT.columns = [{ width: 26 }, { width: 70 }];
  wsT.mergeCells("A1:B1");
  wsT.getCell("A1").value = `Seguimiento del ticket ${codigo}`;
  wsT.getCell("A1").font = { bold: true, size: 15, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  wsT.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
  wsT.getRow(1).height = 28;
  wsT.mergeCells("A2:B2");
  wsT.getCell("A2").value = `Generado: ${fechaHora(new Date().toISOString())}  ·  Uso interno (incluye notas internas)`;
  wsT.getCell("A2").font = { italic: true, size: 9, color: { argb: "FF6B7280" }, name: "Calibri" };

  const datos: [string, string][] = [
    ["Código", codigo],
    ["Estado", incident.estado === "resuelto" ? "Resuelto" : incident.estado],
    ["Punto de venta", incident.punto_venta || "—"],
    ["Código del punto", incident.documento || "—"],
    ["Usuario del punto", incident.nombre || "—"],
    ["Reportado por", `${incident.reportante_nombre || "—"}${incident.reportante_cedula ? ` (C.C. ${incident.reportante_cedula})` : ""}`],
    ["Teléfono", incident.telefono || "—"],
    ["Grupo", grupo],
    ["Tipo de problema", getCategoriaLabel(incident.categoria)],
    ["Técnico / Área", incident.en_area_desarrollo || (incident.cerrado_por_nombre ?? "").startsWith("Área de Desarrollo") ? "Área de Desarrollo" : incident.agente || "Sin asignar"],
    ["Resuelto por", incident.cerrado_por_nombre || "—"],
    ["Pasó por Desarrollo", incident.devuelto_desarrollo || incident.en_area_desarrollo ? "Sí" : "—"],
    ["Creado", fechaHora(incident.created_at)],
    ["Cerrado", fechaHora(incident.fecha_cierre)],
    ["Tiempo de resolución", duracion(incident.created_at, incident.fecha_cierre)],
    ["Descripción", incident.descripcion || "—"],
    ["Solución", incident.solucion || "—"],
    ["Mensajes en el seguimiento", String(mensajes.length)],
  ];
  datos.forEach(([etiqueta, valor], i) => {
    const r = 4 + i;
    const a = wsT.getCell(r, 1);
    const b = wsT.getCell(r, 2);
    a.value = etiqueta;
    b.value = valor;
    a.font = { bold: true, size: 10, color: { argb: AZUL }, name: "Calibri" };
    a.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0EFFA" } };
    b.font = { size: 10, name: "Calibri" };
    a.alignment = { vertical: "top" };
    b.alignment = { vertical: "top", wrapText: true };
    a.border = borde;
    b.border = borde;
  });

  // ── Hoja 2: Seguimiento ──
  const wsS = wb.addWorksheet("Seguimiento", { views: [{ state: "frozen", ySplit: 3, showGridLines: false }] });
  wsS.columns = [{ width: 6 }, { width: 20 }, { width: 26 }, { width: 20 }, { width: 14 }, { width: 70 }, { width: 8 }];
  wsS.mergeCells("A1:G1");
  wsS.getCell("A1").value = `Seguimiento del ticket ${codigo} — ${incident.punto_venta || ""}`;
  wsS.getCell("A1").font = { bold: true, size: 13, color: { argb: "FFFFFFFF" }, name: "Calibri" };
  wsS.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
  wsS.getRow(1).height = 24;
  wsS.mergeCells("A2:G2");
  wsS.getCell("A2").value = "Las notas internas (fondo amarillo) no las vio el punto.";
  wsS.getCell("A2").font = { italic: true, size: 9, color: { argb: "FF6B7280" }, name: "Calibri" };

  const encabezados = ["#", "Fecha y hora", "Autor", "Tipo", "¿Lo vio el punto?", "Mensaje", "Fotos"];
  encabezados.forEach((h, i) => {
    const c = wsS.getCell(3, i + 1);
    c.value = h;
    c.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" }, name: "Calibri" };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    c.border = borde;
  });
  wsS.getRow(3).height = 22;

  mensajes.forEach((m, i) => {
    const r = 4 + i;
    const interno = m.interno || m.tipo === "nota_interna";
    const valores = [
      i + 1,
      fechaHora(m.fecha),
      m.lado === "punto" ? `${m.autor} (punto)` : m.autor,
      tipoLegible(m),
      interno ? "No" : "Sí",
      `${m.texto || ""}${m.editado ? "  (editado)" : ""}`,
      m.imagenes?.length || 0,
    ];
    valores.forEach((v, k) => {
      const c = wsS.getCell(r, k + 1);
      c.value = v;
      c.font = { size: 10, name: "Calibri", bold: k === 3 && m.tipo === "solucion" };
      c.alignment = { vertical: "top", wrapText: k === 5, horizontal: k === 0 || k === 4 || k === 6 ? "center" : "left" };
      c.border = borde;
      const fondo = interno ? "FFFEF9C3" : m.tipo === "solucion" ? "FFDCFCE7" : m.tipo === "aviso" ? "FFF3F4F6" : m.lado === "punto" ? "FFEEF2FF" : undefined;
      if (fondo) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fondo } };
    });
  });
  wsS.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + Math.max(mensajes.length, 1), column: 7 } };

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `seguimiento_${codigo.replace("#", "")}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
