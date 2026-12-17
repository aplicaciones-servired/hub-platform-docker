import { useColorScheme } from "react-native";
import type { EstadoTicket } from "../../modelos/Ticket";

/** Colores de la app. Cada color claro tiene su par oscuro (regla del proyecto: siempre pensar en el modo oscuro). */
export interface Paleta {
  marca: string;
  textoSobreMarca: string;
  fondo: string;
  superficie: string;
  superficieSuave: string;
  borde: string;
  texto: string;
  textoSuave: string;
  peligro: string;
  exito: string;
  aviso: string;
  burbujaPunto: string;
  burbujaPuntoBorde: string;
  burbujaNota: string;
  burbujaNotaBorde: string;
  estados: Record<EstadoTicket, { fondo: string; texto: string }>;
}

export class Tema {
  static readonly claro: Paleta = {
    marca: "#25207E",
    textoSobreMarca: "#FFFFFF",
    fondo: "#F5F6FA",
    superficie: "#FFFFFF",
    superficieSuave: "#F3F4F6",
    borde: "#E5E7EB",
    texto: "#1F2937",
    textoSuave: "#6B7280",
    peligro: "#DC2626",
    exito: "#16A34A",
    aviso: "#EA580C",
    burbujaPunto: "#FFFFFF",
    burbujaPuntoBorde: "#E5E7EB",
    burbujaNota: "#FEF9C3",
    burbujaNotaBorde: "#FDE68A",
    estados: {
      abierto: { fondo: "#DBEAFE", texto: "#1D4ED8" },
      pendiente: { fondo: "#FEF3C7", texto: "#B45309" },
      en_proceso: { fondo: "#EDE9FE", texto: "#6D28D9" },
      resuelto: { fondo: "#DCFCE7", texto: "#15803D" },
    },
  };

  static readonly oscuro: Paleta = {
    marca: "#4F46E5",
    textoSobreMarca: "#FFFFFF",
    fondo: "#0B1120",
    superficie: "#111827",
    superficieSuave: "#1F2937",
    borde: "#374151",
    texto: "#F3F4F6",
    textoSuave: "#9CA3AF",
    peligro: "#F87171",
    exito: "#4ADE80",
    aviso: "#FB923C",
    burbujaPunto: "#1F2937",
    burbujaPuntoBorde: "#374151",
    burbujaNota: "rgba(113, 63, 18, 0.45)",
    burbujaNotaBorde: "#A16207",
    estados: {
      abierto: { fondo: "rgba(37, 99, 235, 0.25)", texto: "#93C5FD" },
      pendiente: { fondo: "rgba(217, 119, 6, 0.25)", texto: "#FCD34D" },
      en_proceso: { fondo: "rgba(124, 58, 237, 0.25)", texto: "#C4B5FD" },
      resuelto: { fondo: "rgba(22, 163, 74, 0.25)", texto: "#86EFAC" },
    },
  };
}

/** Paleta según el modo del celular (claro u oscuro) */
export function useTema(): Paleta {
  return useColorScheme() === "dark" ? Tema.oscuro : Tema.claro;
}
