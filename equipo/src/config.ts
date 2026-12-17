/**
 * Configuración de la app (variables de entorno EXPO_PUBLIC_*).
 * - EXPO_PUBLIC_API_URL: dirección de la API (en eas.json para el APK, en .env para probar en tu PC)
 * - EXPO_PUBLIC_COMPANY: "SERVIRED" (por defecto) o "MULTIRED"; cada empresa tiene su propia API
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");
export const EMPRESA: "SERVIRED" | "MULTIRED" =
  process.env.EXPO_PUBLIC_COMPANY === "MULTIRED" ? "MULTIRED" : "SERVIRED";

/** Cada cuánto se refresca el chat abierto */
export const CHAT_CADA_MS = 5000;
/** Máximo de fotos por mensaje o solución (lo mismo que acepta la API) */
export const MAX_FOTOS = 3;
