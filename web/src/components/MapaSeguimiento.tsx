"use client";

import { useEffect, useRef, useState } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  COLOR,
  ETIQUETA_VISITA,
  codigoTicket,
  formatoDuracion,
  horaColombia,
  tiempoResolviendo,
  salidaDe,
  tramosDelDia,
  type Coordenada,
  type RutaDelDia,
  type TecnicoMapa,
} from "@/lib/seguimiento";

interface Props {
  tecnicos: TecnicoMapa[];
  sede: Coordenada | null;
  seleccionadoId: string | null;
  ruta: RutaDelDia | null;
  onSeleccionar: (id: string) => void;
  /** Modo "Marcar la sede": el siguiente clic en el mapa elige dónde queda */
  marcandoSede: boolean;
  onMarcarSede: (punto: Coordenada) => void;
}

/** Colombia completa, si todavía no hay nadie en el mapa */
const CENTRO_INICIAL: L.LatLngExpression = [4.6, -74.08];
const ZOOM_INICIAL = 6;

/** Texto seguro para los globitos del mapa (evita que un nombre con < > rompa el HTML) */
function seguro(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Círculo con el número del tramo (1, 2, 3...) en el punto de venta */
function iconoNumero(numero: number, color: string): L.DivIcon {
  return L.divIcon({
    className: "",
    html: `<div style="width:28px;height:28px;border-radius:50%;background:${color};color:#fff;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font:700 13px Inter,system-ui,sans-serif">${numero}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

/** Casita de la sede (dibujo SVG, sin imágenes) */
const ICONO_SEDE = L.divIcon({
  className: "",
  html: `<div style="width:34px;height:34px;border-radius:10px;background:${COLOR.sede};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/></svg>
  </div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
});

/** ¿El panel está en modo oscuro? (la clase "dark" en <html>) */
function useModoOscuro(): boolean {
  const [oscuro, setOscuro] = useState(false);
  useEffect(() => {
    const raiz = document.documentElement;
    const revisar = () => setOscuro(raiz.classList.contains("dark"));
    revisar();
    const observador = new MutationObserver(revisar);
    observador.observe(raiz, { attributes: true, attributeFilter: ["class"] });
    return () => observador.disconnect();
  }, []);
  return oscuro;
}

/**
 * Mapa de OpenStreetMap con Leaflet (gratis, sin llave).
 * - Sede: casita. Técnicos: círculo verde (envía) o gris (sin señal) con su nombre.
 * - Técnico elegido: su recorrido del día por TRAMOS, cada uno de un color y con su número donde tocó "Llegué al punto";
 *   el recorrido fuera de un tramo (entre visitas o de regreso a la sede) va gris punteado.
 * - Estilo suave; en modo oscuro el mapa también se oscurece.
 */
export default function MapaSeguimiento({ tecnicos, sede, seleccionadoId, ruta, onSeleccionar, marcandoSede, onMarcarSede }: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const capaTecnicos = useRef<L.LayerGroup | null>(null);
  const capaRuta = useRef<L.LayerGroup | null>(null);
  const capaSede = useRef<L.LayerGroup | null>(null);
  const encuadrado = useRef<string | null>(null);
  const alMarcar = useRef(onMarcarSede);
  alMarcar.current = onMarcarSede;
  const marcando = useRef(marcandoSede);
  marcando.current = marcandoSede;
  const oscuro = useModoOscuro();

  // Crear el mapa una sola vez
  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    const m = L.map(contenedor.current, { zoomControl: false }).setView(CENTRO_INICIAL, ZOOM_INICIAL);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      className: "mapa-capa-base",
    }).addTo(m);
    capaRuta.current = L.layerGroup().addTo(m);
    capaSede.current = L.layerGroup().addTo(m);
    capaTecnicos.current = L.layerGroup().addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => {
      if (marcando.current) alMarcar.current({ lat: e.latlng.lat, lng: e.latlng.lng });
    });
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
    };
  }, []);

  // Cursor de "marcar" mientras se elige la sede
  useEffect(() => {
    if (contenedor.current) contenedor.current.style.cursor = marcandoSede ? "crosshair" : "";
  }, [marcandoSede]);

  // Sede
  useEffect(() => {
    const capa = capaSede.current;
    if (!capa) return;
    capa.clearLayers();
    if (sede) {
      L.marker([sede.lat, sede.lng], { icon: ICONO_SEDE, zIndexOffset: 500 }).bindTooltip("Sede", { direction: "top", offset: [0, -16] }).addTo(capa);
    }
  }, [sede]);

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
        .bindTooltip(seguro(t.nombre), { permanent: true, direction: "top", offset: [0, -10], className: "mapa-etiqueta" })
        .on("click", () => onSeleccionar(t.id))
        .addTo(capa);
    }
    // La primera vez, encuadrar a todos los que están en el mapa (y la sede)
    const m = mapa.current;
    const puntos: L.LatLngTuple[] = tecnicos
      .filter((t) => t.en_jornada && t.ultima_ubicacion)
      .map((t) => [t.ultima_ubicacion!.lat, t.ultima_ubicacion!.lng]);
    if (sede) puntos.push([sede.lat, sede.lng]);
    if (m && !seleccionadoId && encuadrado.current !== "todos" && puntos.length > 0) {
      m.fitBounds(L.latLngBounds(puntos), { padding: [60, 60], maxZoom: 15 });
      encuadrado.current = "todos";
    }
  }, [tecnicos, sede, seleccionadoId, onSeleccionar]);

  // Recorrido del día del técnico elegido, por tramos
  useEffect(() => {
    const capa = capaRuta.current;
    const m = mapa.current;
    if (!capa || !m) return;
    capa.clearLayers();
    if (!ruta) return;

    const tramos = tramosDelDia(ruta.visitas);
    const colorDe = new Map(tramos.map((t) => [t.visita.id, t.color]));

    // Partir el recorrido en pedazos seguidos del mismo tramo (o "libre")
    let pedazo: L.LatLngTuple[] = [];
    let clave: string | null | undefined;
    const dibujar = () => {
      if (pedazo.length < 2) return;
      const color = clave ? colorDe.get(clave) : undefined;
      L.polyline(pedazo, color ? { color, weight: 5, opacity: 0.9 } : { color: COLOR.libre, weight: 3, opacity: 0.8, dashArray: "6 8" }).addTo(capa);
    };
    for (const p of ruta.puntos) {
      const id = p.desplazamiento_id && colorDe.has(p.desplazamiento_id) ? p.desplazamiento_id : null;
      if (clave !== undefined && id !== clave) {
        const ultimo = pedazo[pedazo.length - 1];
        dibujar();
        pedazo = ultimo ? [ultimo] : []; // que los pedazos queden unidos
      }
      clave = id;
      pedazo.push([p.lat, p.lng]);
    }
    dibujar();

    // Punto fijo donde tocó "Llegué al punto", con el número del tramo. Al tocarlo: punto, ticket, horas y tiempo resolviendo
    for (const { visita: v, numero, color } of tramos) {
      const destino =
        v.llegada_lat != null && v.llegada_lng != null
          ? [v.llegada_lat, v.llegada_lng]
          : v.punto_lat != null && v.punto_lng != null
            ? [v.punto_lat, v.punto_lng]
            : null;
      if (!destino) continue;
      const desde = salidaDe(v);
      const tardo = tiempoResolviendo(v);
      const lineas = [
        `<strong>${numero}. ${seguro(v.punto_venta)}</strong>`,
        `Ticket ${seguro(codigoTicket(v.incident_id))} · ${seguro(ETIQUETA_VISITA[v.estado] ?? v.estado)}`,
        `Salió${desde ? ` desde ${seguro(desde)}` : ""}: ${horaColombia(v.inicio_at)}`,
        v.llegada_at ? `Llegó: ${horaColombia(v.llegada_at)}` : "",
        v.fin_at && v.estado === "terminado" ? `Resolvió: ${horaColombia(v.fin_at)}` : "",
        v.fin_at && v.estado === "cancelado" ? `Cancelada: ${horaColombia(v.fin_at)}` : "",
        tardo != null ? `<strong>Tiempo resolviendo: ${formatoDuracion(tardo)}</strong>` : "",
      ].filter(Boolean);
      L.marker(destino as L.LatLngTuple, { icon: iconoNumero(numero, color), zIndexOffset: 400 })
        .bindPopup(lineas.join("<br/>"))
        .addTo(capa);
    }

    // Encuadrar el recorrido cuando se elige otro técnico u otra fecha (no en cada actualización)
    const claveVista = `${ruta.tecnico.id}-${ruta.fecha}`;
    if (encuadrado.current !== claveVista) {
      const todos: L.LatLngTuple[] = ruta.puntos.map((p) => [p.lat, p.lng]);
      for (const { visita: v } of tramos) {
        if (v.llegada_lat != null && v.llegada_lng != null) todos.push([v.llegada_lat, v.llegada_lng]);
      }
      if (todos.length > 0) m.fitBounds(L.latLngBounds(todos), { padding: [60, 60], maxZoom: 16 });
      encuadrado.current = claveVista;
    }
  }, [ruta]);

  return (
    <div className={`relative h-full w-full ${oscuro ? "mapa-oscuro" : ""}`}>
      {/* Estilo suave del mapa; en modo oscuro se invierten los colores de las calles (no los marcadores) */}
      <style>{`
        .mapa-capa-base { filter: saturate(0.55) brightness(1.04); }
        .mapa-oscuro .mapa-capa-base { filter: invert(1) hue-rotate(180deg) brightness(0.85) saturate(0.4); }
        .mapa-oscuro .leaflet-container { background: #111827; }
        .mapa-etiqueta { font: 600 12px Inter, system-ui, sans-serif; border-radius: 8px; padding: 2px 8px; }
      `}</style>
      <div ref={contenedor} className="h-full w-full rounded-xl" style={{ minHeight: 520 }} aria-label="Mapa de técnicos" />
    </div>
  );
}
