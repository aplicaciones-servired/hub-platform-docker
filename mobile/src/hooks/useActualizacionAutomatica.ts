import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { alLlegarNotificacion } from "../services/notifications";

/**
 * Vuelve a pedir los datos de la pantalla cada cierto tiempo (por defecto 15 s) y apenas llega una notificación.
 * - Solo mientras la pantalla está abierta y la app está en primer plano (no gasta datos ni batería).
 * - No recarga la pantalla: solo llama a `actualizar`, que debe cambiar los datos sin borrar lo que el usuario escribe.
 * - Con `pausado` en true no hace nada (por ejemplo, mientras se envía un mensaje).
 */
export function useActualizacionAutomatica(actualizar: () => void, opciones: { cadaMs?: number; pausado?: boolean } = {}) {
  const { cadaMs = 15000, pausado = false } = opciones;

  // Siempre la versión más reciente de la función y de "pausado", sin reiniciar el temporizador
  const actualizarRef = useRef(actualizar);
  const pausadoRef = useRef(pausado);
  useEffect(() => {
    actualizarRef.current = actualizar;
    pausadoRef.current = pausado;
  });

  const tick = useCallback(() => {
    // En segundo plano (app minimizada o pantalla apagada) no se pide nada
    const enSegundoPlano = AppState.currentState === "background" || AppState.currentState === "inactive";
    if (pausadoRef.current || enSegundoPlano) return;
    actualizarRef.current();
  }, []);

  useFocusEffect(
    useCallback(() => {
      const intervalo = setInterval(tick, cadaMs);
      const quitarAviso = alLlegarNotificacion(tick); // llegó una notificación: actualizar ya
      const sub = AppState.addEventListener("change", (estado) => {
        if (estado === "active") tick(); // volvió a la app: actualizar ya
      });
      return () => {
        clearInterval(intervalo);
        quitarAviso();
        sub.remove();
      };
    }, [cadaMs, tick])
  );
}

/** Cambia el estado solo si los datos nuevos son distintos (así la pantalla no se mueve si no llegó nada) */
export function siCambio<T>(nuevo: T) {
  return (anterior: T) => (JSON.stringify(anterior) === JSON.stringify(nuevo) ? anterior : nuevo);
}
