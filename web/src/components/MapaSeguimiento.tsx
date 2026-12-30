"use client";

import { useEffect, useRef, useState } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  COLOR,
  ETIQUETA_VISITA,
  haceCuanto,
  codigoTicket,
  formatoDuracion,
  horaColombia,
  tiempoResolviendo,
  salidaDe,
  tramosDelDia,
  puntoDelRecorrido,
  ORIGEN_PUNTO,
  nombrePunto,
  detallePunto,
  type PuntoVenta,
  type RecorridoTicket,
  type Coordenada,
  type RutaDelDia,
  type TecnicoMapa,
} from "@/lib/seguimiento";

interface Props {
  tecnicos: TecnicoMapa[];
  sede: Coordenada | null;
  seleccionadoId: string | null;
  ruta: RutaDelDia | null;
  /** El recorrido de un ticket para ver solo ese en el mapa (null = todo el día) */
  recorrido?: RecorridoTicket | null;
  onSeleccionar: (id: string) => void;
  /** Modo "Marcar la sede": el siguiente clic en el mapa elige dónde queda */
  marcandoSede: boolean;
  onMarcarSede: (punto: Coordenada) => void;
  /** Capa "Puntos de venta": los que ya tienen ubicación (null = capa apagada) */
  puntosVenta?: PuntoVenta[] | null;
  /** Modo "Mover puntos": los marcadores se pueden arrastrar */
  moviendoPuntos?: boolean;
  /** Al soltar un punto arrastrado. Devuelve false si no se movió (el marcador vuelve a su sitio). */
  onMoverPunto?: (punto: PuntoVenta, a: Coordenada) => Promise<boolean>;
  /** Quitar un punto del mapa (botón en la tarjeta que sale al hacer clic en la tiendita) */
  onQuitarPunto?: (punto: PuntoVenta) => void;
  /** Ubicar a mano un punto sin ubicación: el siguiente clic en el mapa dice dónde queda */
  ubicandoPunto?: boolean;
  onUbicarPunto?: (a: Coordenada) => void;
  /** Ir a un punto (desde el buscador). `vez` cambia en cada búsqueda para volver aunque sea el mismo. */
  enfocado?: { user_id: string; lat: number; lng: number; vez: number } | null;
}

/** Marcador del punto de venta: una tiendita del color según qué tan segura es su ubicación */
function iconoPunto(color: string, moviendo: boolean): L.DivIcon {
  return L.divIcon({
    className: "",
    html: `<div style="width:24px;height:24px;border-radius:7px;background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;${moviendo ? "cursor:grab;outline:2px dashed " + color + ";outline-offset:2px;" : ""}">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M3 9h18"/><path d="M10 20v-5h4v5"/></svg>
    </div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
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

/**
 * Estilo del mapa, tipo Google / Apple: CARTO Voyager (claro) y Dark Matter (oscuro).
 * CARTO pide una llave gratuita (NEXT_PUBLIC_MAPA_CLAVE, se pide en carto.com/basemaps/apikey).
 * Sin llave, o si CARTO no responde, se usa el mapa estándar de OpenStreetMap con un filtro suave.
 */
const CLAVE_MAPA = process.env.NEXT_PUBLIC_MAPA_CLAVE?.trim() ?? "";
const ATRIBUCION_OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const ATRIBUCION_CARTO = `${ATRIBUCION_OSM} &copy; <a href="https://carto.com/attribution/">CARTO</a>`;

function capaOsm(): L.TileLayer {
  return L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: ATRIBUCION_OSM,
    className: "mapa-capa-base mapa-osm",
  });
}

function capaCarto(oscuro: boolean): L.TileLayer {
  const estilo = oscuro ? "dark_all" : "voyager";
  return L.tileLayer(`https://basemaps.cartocdn.com/rastertiles/${estilo}/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(CLAVE_MAPA)}`, {
    maxNativeZoom: 18,
    maxZoom: 20,
    attribution: ATRIBUCION_CARTO,
    className: "mapa-capa-base",
  });
}

/** Punto a `metros` de `centro` en la dirección `grados` (0 = norte) */
function puntoHacia(centro: L.LatLng, grados: number, metros: number): L.LatLngTuple {
  const rad = (grados * Math.PI) / 180;
  const dLat = (metros * Math.cos(rad)) / 111_320;
  const dLng = (metros * Math.sin(rad)) / (111_320 * Math.cos((centro.lat * Math.PI) / 180));
  return [centro.lat + dLat, centro.lng + dLng];
}

/** El "cono" de dirección (como en Google Maps): un abanico de 60° y 45 m hacia donde va o mira el técnico */
function puntosCono(centro: L.LatLng, rumbo: number): L.LatLngTuple[] {
  const arco: L.LatLngTuple[] = [];
  for (let g = -30; g <= 30; g += 10) arco.push(puntoHacia(centro, rumbo + g, 45));
  return [[centro.lat, centro.lng], ...arco];
}

/**
 * Suaviza un poco la línea para que el temblor del GPS (5 a 20 m en ciudad) no se vea en zigzag.
 * Solo para dibujar: los datos guardados no cambian. Deja exactos el primer y el último punto.
 */
export function suavizar(puntos: L.LatLngTuple[]): L.LatLngTuple[] {
  if (puntos.length < 3) return puntos;
  const salida: L.LatLngTuple[] = [puntos[0]];
  for (let i = 1; i < puntos.length - 1; i++) {
    const [a, b, c] = [puntos[i - 1], puntos[i], puntos[i + 1]];
    salida.push([a[0] * 0.25 + b[0] * 0.5 + c[0] * 0.25, a[1] * 0.25 + b[1] * 0.5 + c[1] * 0.25]);
  }
  salida.push(puntos[puntos.length - 1]);
  return salida;
}

/** Lo que dura el deslizamiento del círculo de un punto al siguiente */
const DURACION_DESLIZAR_MS = 1_200;

/**
 * Mueve el círculo suavemente hasta `destino`. Si el salto es muy grande (más de 2 km, por ejemplo al volver
 * la señal), lo pone directo, para no dibujar un recorrido que no hizo.
 */
function deslizarCirculo(
  marcador: L.CircleMarker,
  destino: L.LatLng,
  alMover: (aqui: L.LatLng) => void,
  alTerminar: () => void
): () => void {
  const origen = marcador.getLatLng();
  if (origen.equals(destino) || origen.distanceTo(destino) > 2_000) {
    marcador.setLatLng(destino);
    alMover(destino);
    alTerminar();
    return () => undefined;
  }
  const inicio = performance.now();
  let cuadro = 0;
  const paso = (t: number) => {
    const avance = Math.min(1, (t - inicio) / DURACION_DESLIZAR_MS);
    const suave = avance < 0.5 ? 2 * avance * avance : 1 - Math.pow(-2 * avance + 2, 2) / 2;
    marcador.setLatLng([origen.lat + (destino.lat - origen.lat) * suave, origen.lng + (destino.lng - origen.lng) * suave]);
    alMover(marcador.getLatLng());
    if (avance < 1) cuadro = requestAnimationFrame(paso);
    else alTerminar();
  };
  cuadro = requestAnimationFrame(paso);
  return () => cancelAnimationFrame(cuadro);
}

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
 * - Estilo tipo Google / Apple (CARTO), claro u oscuro según el panel; sin llave, OpenStreetMap con filtro suave.
 * - Cono de dirección hacia donde va o mira el técnico, y la línea que crece detrás de su círculo.
 */
export default function MapaSeguimiento({
  tecnicos,
  sede,
  seleccionadoId,
  ruta,
  recorrido = null,
  onSeleccionar,
  marcandoSede,
  onMarcarSede,
  puntosVenta = null,
  moviendoPuntos = false,
  onMoverPunto,
  onQuitarPunto,
  ubicandoPunto = false,
  onUbicarPunto,
  enfocado = null,
}: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const capaTecnicos = useRef<L.LayerGroup | null>(null);
  const capaRuta = useRef<L.LayerGroup | null>(null);
  const capaSede = useRef<L.LayerGroup | null>(null);
  const capaPuntos = useRef<L.LayerGroup | null>(null);
  const marcadoresPunto = useRef(new Map<string, L.Marker>());
  const alMoverPunto = useRef(onMoverPunto);
  alMoverPunto.current = onMoverPunto;
  const alQuitarPunto = useRef(onQuitarPunto);
  alQuitarPunto.current = onQuitarPunto;
  const alUbicar = useRef(onUbicarPunto);
  alUbicar.current = onUbicarPunto;
  const ubicando = useRef(ubicandoPunto);
  ubicando.current = ubicandoPunto;
  const sedeActual = useRef(sede);
  sedeActual.current = sede;
  /** La primera vez que llegan los puntos, alejar el mapa para que se vean todos (una sola vez) */
  const vistaConPuntos = useRef(false);
  const encuadrado = useRef<string | null>(null);
  /** Un círculo por técnico (se reutiliza para poder deslizarlo) */
  const marcadores = useRef(new Map<string, L.CircleMarker>());
  /** Para cortar la animación en curso de un técnico si llega otra ubicación */
  const animaciones = useRef(new Map<L.CircleMarker, () => void>());
  const alSeleccionar = useRef(onSeleccionar);
  alSeleccionar.current = onSeleccionar;
  /** El fondo del mapa (CARTO u OpenStreetMap) */
  const capaBase = useRef<L.TileLayer | null>(null);
  /** Un cono de dirección por técnico (se mueve con su círculo) */
  const conos = useRef(new Map<string, L.Polygon>());
  const rumbos = useRef(new Map<string, number>());
  /** La "punta" de la línea: del último punto del recorrido hasta donde va el círculo del técnico elegido */
  const capaPunta = useRef<L.LayerGroup | null>(null);
  const punta = useRef<L.Polyline | null>(null);
  const finRuta = useRef<{ tecnicoId: string; punto: L.LatLng; estilo: L.PolylineOptions } | null>(null);
  const seleccionado = useRef(seleccionadoId);
  seleccionado.current = seleccionadoId;
  const alMarcar = useRef(onMarcarSede);
  alMarcar.current = onMarcarSede;
  const marcando = useRef(marcandoSede);
  marcando.current = marcandoSede;
  const oscuro = useModoOscuro();

  /** Mueve el cono y, si es el técnico elegido, estira la punta de la línea hasta donde va el círculo */
  const acompanar = (tecnicoId: string, aqui: L.LatLng) => {
    const cono = conos.current.get(tecnicoId);
    const rumbo = rumbos.current.get(tecnicoId);
    if (cono && rumbo != null) cono.setLatLngs(puntosCono(aqui, rumbo));
    const fin = finRuta.current;
    if (fin && fin.tecnicoId === tecnicoId && tecnicoId === seleccionado.current && capaPunta.current) {
      if (!punta.current) punta.current = L.polyline([fin.punto, aqui], fin.estilo).addTo(capaPunta.current);
      else punta.current.setLatLngs([fin.punto, aqui]).setStyle(fin.estilo);
    }
  };

  const deslizar = (tecnicoId: string, marcador: L.CircleMarker, destino: L.LatLng) => {
    animaciones.current.get(marcador)?.(); // si venía deslizándose, cortar y seguir desde donde está
    const parar = deslizarCirculo(
      marcador,
      destino,
      (aqui) => acompanar(tecnicoId, aqui),
      () => animaciones.current.delete(marcador)
    );
    animaciones.current.set(marcador, parar);
  };

  // Crear el mapa una sola vez
  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    const m = L.map(contenedor.current, { zoomControl: false }).setView(CENTRO_INICIAL, ZOOM_INICIAL);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    // El técnico (círculo y cono) va por encima de la casita de la sede y de los números,
    // para que no quede tapado cuando está en la sede o en el punto
    // Puntos de venta: debajo de los números de los tramos; en "Mover puntos" suben por encima de todo
    m.createPane("puntos").style.zIndex = "590";
    m.createPane("conos").style.zIndex = "640";
    m.createPane("tecnicos").style.zIndex = "650";
    capaPuntos.current = L.layerGroup().addTo(m);
    capaRuta.current = L.layerGroup().addTo(m);
    capaPunta.current = L.layerGroup().addTo(m);
    capaSede.current = L.layerGroup().addTo(m);
    capaTecnicos.current = L.layerGroup().addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => {
      if (marcando.current) alMarcar.current({ lat: e.latlng.lat, lng: e.latlng.lng });
      else if (ubicando.current) alUbicar.current?.({ lat: e.latlng.lat, lng: e.latlng.lng });
    });
    mapa.current = m;
    const enCurso = animaciones.current;
    const circulos = marcadores.current;
    const abanicos = conos.current;
    const tiendas = marcadoresPunto.current;
    return () => {
      // Al quitar el mapa se van también sus círculos: olvidarlos para crearlos de nuevo en el mapa nuevo
      for (const parar of enCurso.values()) parar();
      enCurso.clear();
      circulos.clear();
      abanicos.clear();
      tiendas.clear();
      punta.current = null;
      capaBase.current = null;
      m.remove();
      mapa.current = null;
    };
  }, []);

  // Fondo del mapa: estilo tipo Google / Apple (claro u oscuro según el panel). Si CARTO falla, OpenStreetMap.
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    capaBase.current?.remove();
    if (!CLAVE_MAPA) {
      capaBase.current = capaOsm().addTo(m);
      return;
    }
    const carto = capaCarto(oscuro);
    let cargadas = 0;
    let errores = 0;
    carto.on("tileload", () => cargadas++);
    carto.on("tileerror", () => {
      errores++;
      // CARTO no responde (llave mala o sin servicio): cambiar al mapa de siempre para no dejar el fondo en blanco
      if (cargadas === 0 && errores >= 4 && capaBase.current === carto) {
        carto.remove();
        capaBase.current = capaOsm().addTo(m);
      }
    });
    capaBase.current = carto.addTo(m);
    carto.bringToBack();
  }, [oscuro]);

  // Cursor de "marcar" mientras se elige la sede
  useEffect(() => {
    if (contenedor.current) contenedor.current.style.cursor = marcandoSede || ubicandoPunto ? "crosshair" : "";
  }, [marcandoSede, ubicandoPunto]);

  // Puntos de venta: una tiendita por punto con ubicación. En "Mover puntos" se pueden arrastrar.
  useEffect(() => {
    const capa = capaPuntos.current;
    if (!capa) return;
    const panel = mapa.current?.getPane("puntos");
    if (panel) panel.style.zIndex = moviendoPuntos ? "700" : "590"; // para arrastrarlos aunque el técnico esté encima
    capa.clearLayers();
    marcadoresPunto.current.clear();
    for (const p of puntosVenta ?? []) {
      if (p.lat == null || p.lng == null || !p.origen) continue;
      const original = L.latLng(p.lat, p.lng);
      const marcador = L.marker(original, {
        icon: iconoPunto(ORIGEN_PUNTO[p.origen].color, moviendoPuntos),
        draggable: moviendoPuntos,
        pane: "puntos",
        autoPan: true,
      })
        .bindTooltip(
          `<b>${seguro(nombrePunto(p))}</b><br/><span style="opacity:.75">${seguro(detallePunto(p))}</span>`,
          { direction: "top", offset: [0, -12] }
        )
        .addTo(capa);
      // Clic: tarjeta con el detalle y el botón para quitarlo del mapa
      marcador.bindPopup(
        `<div style="min-width:190px">
          <b>${seguro(nombrePunto(p))}</b><br/>
          <span style="opacity:.75">${seguro(detallePunto(p))}</span>
          <button type="button" data-quitar-punto style="display:block;width:100%;margin-top:8px;padding:6px 8px;border:1px solid #DC2626;border-radius:6px;background:#FEF2F2;color:#B91C1C;font-weight:600;font-size:12px;cursor:pointer">Quitar del mapa</button>
        </div>`,
        { offset: [0, -8] }
      );
      marcador.on("popupopen", (e) => {
        marcador.closeTooltip();
        const boton = e.popup.getElement()?.querySelector<HTMLButtonElement>("[data-quitar-punto]");
        if (boton) {
          boton.onclick = () => {
            marcador.closePopup();
            alQuitarPunto.current?.(p);
          };
        }
      });
      marcador.on("dragend", async () => {
        const a = marcador.getLatLng();
        const movido = (await alMoverPunto.current?.(p, { lat: a.lat, lng: a.lng })) ?? false;
        if (!movido) marcador.setLatLng(original);
      });
      marcadoresPunto.current.set(p.user_id, marcador);
    }
    // Primera carga: que se vean todos los puntos, los técnicos y la sede (si no está viendo un técnico)
    const m = mapa.current;
    if (m && !vistaConPuntos.current && marcadoresPunto.current.size > 0 && !seleccionado.current) {
      const todos: L.LatLng[] = [...marcadoresPunto.current.values()].map((mk) => mk.getLatLng());
      for (const mk of marcadores.current.values()) todos.push(mk.getLatLng());
      if (sedeActual.current) todos.push(L.latLng(sedeActual.current.lat, sedeActual.current.lng));
      m.fitBounds(L.latLngBounds(todos), { padding: [60, 60], maxZoom: 15 });
      vistaConPuntos.current = true;
    }
  }, [puntosVenta, moviendoPuntos]);

  // Ir al punto elegido en el buscador y mostrar su nombre
  useEffect(() => {
    const m = mapa.current;
    if (!m || !enfocado) return;
    m.flyTo([enfocado.lat, enfocado.lng], Math.max(m.getZoom(), 17), { duration: 0.8 });
    const abrir = () => marcadoresPunto.current.get(enfocado.user_id)?.openTooltip();
    m.once("moveend", abrir);
    return () => {
      m.off("moveend", abrir);
    };
  }, [enfocado]);

  // Sede
  useEffect(() => {
    const capa = capaSede.current;
    if (!capa) return;
    capa.clearLayers();
    if (sede) {
      L.marker([sede.lat, sede.lng], { icon: ICONO_SEDE, zIndexOffset: 500 }).bindTooltip("Sede", { direction: "top", offset: [0, -16] }).addTo(capa);
    }
  }, [sede]);

  // Técnicos: un círculo con su nombre en la última ubicación.
  // Los círculos se reutilizan y se DESLIZAN hasta la ubicación nueva (en vez de borrarlos y dibujarlos otra vez),
  // así se ve que el técnico avanza. El elegido muestra además hace cuánto llegó su última ubicación.
  useEffect(() => {
    const capa = capaTecnicos.current;
    if (!capa) return;
    const ahora = new Date();
    const visibles = new Set<string>();
    for (const t of tecnicos) {
      if (!t.en_jornada || !t.ultima_ubicacion) continue;
      visibles.add(t.id);
      const elegido = t.id === seleccionadoId;
      const destino = L.latLng(t.ultima_ubicacion.lat, t.ultima_ubicacion.lng);
      const estilo: L.CircleMarkerOptions = {
        radius: elegido ? 11 : 9,
        color: elegido ? COLOR.seleccionado : "#FFFFFF",
        weight: elegido ? 4 : 2,
        fillColor: t.conectado ? COLOR.conectado : COLOR.sinSenal,
        fillOpacity: 1,
      };
      const etiqueta = elegido
        ? `${seguro(t.nombre)} · ${t.conectado ? "" : "sin señal · "}${haceCuanto(new Date(t.ultima_ubicacion.tomada_at), ahora)}`
        : seguro(t.nombre);

      // Cono de dirección (si se sabe hacia dónde va o mira): azul si envía, gris si está sin señal
      const rumbo = t.ultima_ubicacion.rumbo;
      const colorCono = t.conectado ? COLOR.cono : COLOR.sinSenal;
      if (rumbo != null) {
        rumbos.current.set(t.id, rumbo);
        const cono = conos.current.get(t.id);
        if (cono && capa.hasLayer(cono)) {
          cono.setStyle({ fillColor: colorCono });
          // Giró el celular sin moverse: girar el cono desde donde está el círculo
          const aqui = marcadores.current.get(t.id)?.getLatLng();
          if (aqui) cono.setLatLngs(puntosCono(aqui, rumbo));
        }
        else {
          const desde = marcadores.current.get(t.id)?.getLatLng() ?? destino;
          conos.current.set(
            t.id,
            L.polygon(puntosCono(desde, rumbo), { pane: "conos", stroke: false, fillColor: colorCono, fillOpacity: 0.28, interactive: false }).addTo(capa)
          );
        }
      } else {
        rumbos.current.delete(t.id);
        const cono = conos.current.get(t.id);
        if (cono) capa.removeLayer(cono);
        conos.current.delete(t.id);
      }

      const existente = marcadores.current.get(t.id);
      if (existente && capa.hasLayer(existente)) {
        existente.setStyle(estilo).setRadius(estilo.radius!).setTooltipContent(etiqueta);
        existente.bringToFront();
        deslizar(t.id, existente, destino);
      } else {
        const nuevo = L.circleMarker(destino, { ...estilo, pane: "tecnicos" })
          .bindTooltip(etiqueta, { permanent: true, direction: "top", offset: [0, -10], className: "mapa-etiqueta" })
          .on("click", () => alSeleccionar.current(t.id))
          .addTo(capa);
        marcadores.current.set(t.id, nuevo);
        acompanar(t.id, destino);
      }
    }
    // Quitar los que ya no están en ruta
    for (const [id, cono] of conos.current) {
      if (!visibles.has(id)) {
        capa.removeLayer(cono);
        conos.current.delete(id);
        rumbos.current.delete(id);
      }
    }
    for (const [id, marcador] of marcadores.current) {
      if (!visibles.has(id)) {
        animaciones.current.get(marcador)?.();
        animaciones.current.delete(marcador);
        capa.removeLayer(marcador);
        marcadores.current.delete(id);
      }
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
    // deslizar y acompanar solo leen refs: no hace falta repetir el efecto cuando cambian
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tecnicos, sede, seleccionadoId]);

  // Recorrido del día del técnico elegido, por tramos
  useEffect(() => {
    const capa = capaRuta.current;
    const m = mapa.current;
    if (!capa || !m) return;
    capa.clearLayers();
    capaPunta.current?.clearLayers();
    punta.current = null;
    finRuta.current = null;
    if (!ruta) return;

    // Solo el ticket elegido (si hay uno): sus puntos y su número; si no, todo el día
    const tramos = tramosDelDia(ruta.visitas).filter((t) => !recorrido || t.visita.id === recorrido.visita.id);
    const colorDe = new Map(tramos.map((t) => [t.visita.id, t.color]));
    const puntos = recorrido ? ruta.puntos.filter((p) => puntoDelRecorrido(p, recorrido)) : ruta.puntos;
    // Fuera de un tramo (regreso a la sede) la línea va gris; dentro del ticket elegido, del color del ticket
    const colorRegreso = recorrido ? recorrido.color : undefined;

    // Partir el recorrido en pedazos seguidos del mismo tramo (o "libre")
    let pedazo: L.LatLngTuple[] = [];
    let clave: string | null | undefined;
    const estiloDe = (c: string | null | undefined): L.PolylineOptions => {
      const color = c ? colorDe.get(c) : undefined;
      if (color) return { color, weight: 5, opacity: 0.9, lineCap: "round", lineJoin: "round" };
      // Regreso a la sede: punteado (del color del ticket si se ve uno solo)
      return { color: colorRegreso ?? COLOR.libre, weight: 3, opacity: 0.8, dashArray: "6 8", lineCap: "round", lineJoin: "round" };
    };
    const dibujar = () => {
      if (pedazo.length < 2) return;
      L.polyline(suavizar(pedazo), estiloDe(clave)).addTo(capa);
    };
    for (const p of puntos) {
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

    // Dónde termina el recorrido: desde ahí la "punta" de la línea sigue al círculo del técnico mientras se mueve
    const ultimo = puntos[puntos.length - 1];
    const enRuta = ruta.jornadas.some((j) => !j.fin_at) && (!recorrido || recorrido.actual);
    if (ultimo && enRuta) {
      finRuta.current = { tecnicoId: ruta.tecnico.id, punto: L.latLng(ultimo.lat, ultimo.lng), estilo: estiloDe(clave) };
      const circulo = marcadores.current.get(ruta.tecnico.id);
      if (circulo) acompanar(ruta.tecnico.id, circulo.getLatLng());
    }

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
    const claveVista = `${ruta.tecnico.id}-${ruta.fecha}-${recorrido?.visita.id ?? "todo"}`;
    if (encuadrado.current !== claveVista) {
      const todos: L.LatLngTuple[] = puntos.map((p) => [p.lat, p.lng]);
      for (const { visita: v } of tramos) {
        if (v.llegada_lat != null && v.llegada_lng != null) todos.push([v.llegada_lat, v.llegada_lng]);
      }
      // Un solo ticket se ve más de cerca (sus calles); todo el día, un poco más lejos
      if (todos.length > 0) m.fitBounds(L.latLngBounds(todos), { padding: [60, 60], maxZoom: recorrido ? 18 : 16 });
      encuadrado.current = claveVista;
    }
    // acompanar solo lee refs: no hace falta repetir el efecto cuando cambia
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruta, recorrido?.visita.id, recorrido?.desde, recorrido?.hasta, recorrido?.actual]);

  return (
    <div className={`relative h-full w-full ${oscuro ? "mapa-oscuro" : ""}`}>
      {/* Solo para el mapa de respaldo (OpenStreetMap): estilo suave y, en modo oscuro, colores invertidos.
          El mapa de CARTO ya trae su versión clara y oscura. */}
      <style>{`
        .mapa-osm { filter: saturate(0.55) brightness(1.04); }
        .mapa-oscuro .mapa-osm { filter: invert(1) hue-rotate(180deg) brightness(0.85) saturate(0.4); }
        .mapa-oscuro .leaflet-container { background: #111827; }
        .mapa-etiqueta { font: 600 12px Inter, system-ui, sans-serif; border-radius: 8px; padding: 2px 8px; }
      `}</style>
      <div ref={contenedor} className="h-full w-full rounded-xl" style={{ minHeight: 520 }} aria-label="Mapa de técnicos" />
    </div>
  );
}
