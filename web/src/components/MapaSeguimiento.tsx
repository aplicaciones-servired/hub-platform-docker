"use client";

import { useEffect, useRef } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { COLOR, ETIQUETA_VISITA, horaColombia, type RutaDelDia, type TecnicoMapa } from "@/lib/seguimiento";

interface Props {
  tecnicos: TecnicoMapa[];
  seleccionadoId: string | null;
  ruta: RutaDelDia | null;
  onSeleccionar: (id: string) => void;
}

/** Colombia completa, si todavía no hay nadie en el mapa */
const CENTRO_INICIAL: L.LatLngExpression = [4.6, -74.08];
const ZOOM_INICIAL = 6;

/** Texto seguro para los globitos del mapa (evita que un nombre con < > rompa el HTML) */
function seguro(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * Mapa de OpenStreetMap con Leaflet (gratis, sin llave).
 * - Un círculo por técnico en su última ubicación: verde si envía, gris si no tiene señal.
 * - Si hay un técnico elegido: su recorrido del día (línea morada), dónde empezó y los puntos que visitó (naranja).
 */
export default function MapaSeguimiento({ tecnicos, seleccionadoId, ruta, onSeleccionar }: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const capaTecnicos = useRef<L.LayerGroup | null>(null);
  const capaRuta = useRef<L.LayerGroup | null>(null);
  const encuadrado = useRef<string | null>(null);

  // Crear el mapa una sola vez
  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    const m = L.map(contenedor.current).setView(CENTRO_INICIAL, ZOOM_INICIAL);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    capaRuta.current = L.layerGroup().addTo(m);
    capaTecnicos.current = L.layerGroup().addTo(m);
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
    };
  }, []);

  // Técnicos: un círculo con su nombre en la última ubicación
  useEffect(() => {
    const capa = capaTecnicos.current;
    if (!capa) return;
    capa.clearLayers();
    for (const t of tecnicos) {
      if (!t.en_jornada || !t.ultima_ubicacion) continue;
      const elegido = t.id === seleccionadoId;
      L.circleMarker([t.ultima_ubicacion.lat, t.ultima_ubicacion.lng], {
        radius: elegido ? 11 : 9,
        color: elegido ? COLOR.seleccionado : "#FFFFFF",
        weight: elegido ? 4 : 2,
        fillColor: t.conectado ? COLOR.conectado : COLOR.sinSenal,
        fillOpacity: 1,
      })
        .bindTooltip(seguro(t.nombre), { permanent: true, direction: "top", offset: [0, -10] })
        .on("click", () => onSeleccionar(t.id))
        .addTo(capa);
    }
    // La primera vez, encuadrar a todos los que están en el mapa
    const m = mapa.current;
    const con = tecnicos.filter((t) => t.en_jornada && t.ultima_ubicacion);
    if (m && !seleccionadoId && encuadrado.current !== "todos" && con.length > 0) {
      m.fitBounds(L.latLngBounds(con.map((t) => [t.ultima_ubicacion!.lat, t.ultima_ubicacion!.lng])), {
        padding: [60, 60],
        maxZoom: 15,
      });
      encuadrado.current = "todos";
    }
  }, [tecnicos, seleccionadoId, onSeleccionar]);

  // Recorrido del día del técnico elegido
  useEffect(() => {
    const capa = capaRuta.current;
    const m = mapa.current;
    if (!capa || !m) return;
    capa.clearLayers();
    if (!ruta) return;

    const linea = ruta.puntos.map((p) => [p.lat, p.lng] as L.LatLngTuple);
    if (linea.length > 1) {
      L.polyline(linea, { color: COLOR.ruta, weight: 4, opacity: 0.8 }).addTo(capa);
    }
    if (linea.length > 0) {
      L.circleMarker(linea[0], { radius: 6, color: COLOR.ruta, fillColor: "#FFFFFF", fillOpacity: 1, weight: 3 })
        .bindTooltip(`Inicio ${horaColombia(ruta.puntos[0].tomada_at)}`)
        .addTo(capa);
    }

    // Puntos de venta visitados (si ya se sabe dónde quedan)
    for (const v of ruta.visitas) {
      if (v.punto_lat == null || v.punto_lng == null) continue;
      const lineas = [
        `<strong>${seguro(v.punto_venta)}</strong>`,
        seguro(ETIQUETA_VISITA[v.estado] ?? v.estado),
        v.inicio_at ? `Salió: ${horaColombia(v.inicio_at)}` : "",
        v.llegada_at ? `Llegó: ${horaColombia(v.llegada_at)}` : "",
        v.fin_at ? `Terminó: ${horaColombia(v.fin_at)}` : "",
      ].filter(Boolean);
      L.circleMarker([v.punto_lat, v.punto_lng], {
        radius: 8,
        color: "#FFFFFF",
        weight: 2,
        fillColor: COLOR.punto,
        fillOpacity: 1,
      })
        .bindPopup(lineas.join("<br/>"))
        .addTo(capa);
    }

    // Encuadrar el recorrido cuando se elige otro técnico u otra fecha (no en cada actualización)
    const clave = `${ruta.tecnico.id}-${ruta.fecha}`;
    if (encuadrado.current !== clave) {
      const todos: L.LatLngTuple[] = [
        ...linea,
        ...ruta.visitas.filter((v) => v.punto_lat != null).map((v) => [v.punto_lat!, v.punto_lng!] as L.LatLngTuple),
      ];
      if (todos.length > 0) m.fitBounds(L.latLngBounds(todos), { padding: [60, 60], maxZoom: 16 });
      encuadrado.current = clave;
    }
  }, [ruta]);

  return <div ref={contenedor} className="h-full w-full rounded-xl" style={{ minHeight: 480 }} aria-label="Mapa de técnicos" />;
}
