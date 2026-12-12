import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { useAuth } from "./AuthContext";
import { api } from "../services/api";
import { guardarDato, leerDato } from "../services/storage";
import { alLlegarNotificacion } from "../services/notifications";

// Un aviso nuevo para el punto (los mismos que salen en Inicio)
export interface AvisoNuevo {
  id: string;
  ticketId: string;
  texto: string;
  tipo: string;
  fecha: string;
}

interface AvisosContextValue {
  todos: AvisoNuevo[];                    // Todos los avisos recientes (Inicio los muestra en su lista)
  actualizar: () => void;                 // Volver a pedirlos ya
  pendientes: AvisoNuevo[];               // Avisos que el punto todavía no ha visto (el más nuevo primero)
  marcarVisto: (ticketId: string) => void; // Se llama al entrar al detalle de ese ticket
}

const AvisosContext = createContext<AvisosContextValue>({ todos: [], actualizar: () => {}, pendientes: [], marcarVisto: () => {} });

const CADA_MS = 15000;

/**
 * Revisa cada 15 s (y al llegar una notificación) si hay avisos nuevos para el punto.
 * Recuerda en el celular hasta qué fecha vio cada ticket, para que el aviso verde
 * no vuelva a salir al cerrar y abrir la app.
 */
export function AvisosProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [avisos, setAvisos] = useState<AvisoNuevo[]>([]);
  // ticketId -> fecha (ms) hasta la que ya se vio. "_desde": desde cuándo se cuentan avisos (no mostrar los viejos)
  const [vistos, setVistos] = useState<Record<string, number> | null>(null);
  const clave = user ? `avisos_vistos_${user.id}` : null;
  const vistosRef = useRef(vistos);
  vistosRef.current = vistos;

  // Al iniciar sesión: leer lo que ya vio; la primera vez, empezar a contar desde ahora
  useEffect(() => {
    if (!clave) {
      setVistos(null);
      setAvisos([]);
      return;
    }
    leerDato(clave).then((guardado) => {
      let datos: Record<string, number> | null = null;
      try {
        datos = guardado ? JSON.parse(guardado) : null;
      } catch {
        datos = null;
      }
      if (!datos || typeof datos._desde !== "number") {
        // Primera vez en este celular: -1 = "todavía no sé desde cuándo"; se fija con la primera revisión
        datos = { _desde: -1 };
      }
      setVistos(datos);
    });
  }, [clave]);

  // Primera vez en este celular: los avisos que ya existían no se muestran; cuentan solo los que lleguen después.
  // La marca se pone apenas llega la PRIMERA revisión, aunque la lista venga vacía (antes, con la lista vacía,
  // la marca se ponía con el primer mensaje nuevo y ese mensaje quedaba como "visto").
  // Se usan las fechas del servidor (no el reloj del celular, que puede estar desajustado).
  const fijarDesde = useCallback(
    (lista: AvisoNuevo[]) => {
      const actual = vistosRef.current;
      if (!clave || !actual || actual._desde !== -1) return;
      const ultimo = lista.reduce((max, a) => Math.max(max, new Date(a.fecha).getTime()), 0);
      const datos = { ...actual, _desde: ultimo };
      vistosRef.current = datos;
      setVistos(datos);
      guardarDato(clave, JSON.stringify(datos));
    },
    [clave]
  );
  const primeraLista = useRef<AvisoNuevo[] | null>(null);
  useEffect(() => {
    primeraLista.current = null; // otro usuario o cerró sesión: se empieza de nuevo
  }, [clave]);
  useEffect(() => {
    // Si la lista llegó antes de leer lo guardado en el celular, se fija apenas se lea
    if (vistos && vistos._desde === -1 && primeraLista.current) fijarDesde(primeraLista.current);
  }, [vistos, fijarDesde]);

  const revisar = useCallback(() => {
    if (!user || AppState.currentState === "background") return;
    api
      .get<{ items: Array<{ id: string; content: string; created_at: string; is_bot: boolean; metadata?: { ticketId?: string; tipo?: string } | null }> }>(
        "/chat/history?limit=50"
      )
      .then((res) => {
        const lista = (res.items ?? [])
          .filter((m) => m.is_bot && m.metadata?.ticketId)
          .map((m) => ({
            id: m.id,
            ticketId: m.metadata!.ticketId!,
            texto: m.content,
            // Los avisos viejos no traen tipo: antes solo existían los de "resuelto" y "pasó a Desarrollo"
            tipo: m.metadata?.tipo ?? (/escalado|Área de Desarrollo/i.test(m.content) ? "escalado" : "resuelto"),
            fecha: m.created_at,
          }));
        if (!primeraLista.current) primeraLista.current = lista;
        fijarDesde(lista);
        setAvisos((antes) => (JSON.stringify(antes) === JSON.stringify(lista) ? antes : lista));
      })
      .catch(() => {}); // en segundo plano: si falla, se intenta en la siguiente vuelta
  }, [user, fijarDesde]);

  useEffect(() => {
    if (!user) return;
    revisar();
    const intervalo = setInterval(revisar, CADA_MS);
    const quitar = alLlegarNotificacion(revisar);
    const sub = AppState.addEventListener("change", (e) => {
      if (e === "active") revisar();
    });
    return () => {
      clearInterval(intervalo);
      quitar();
      sub.remove();
    };
  }, [user, revisar]);

  const pendientes = useMemo(() => {
    if (!vistos || vistos._desde === -1) return [];
    return avisos
      .filter((a) => {
        const t = new Date(a.fecha).getTime();
        return t > (vistos[a.ticketId] ?? vistos._desde);
      })
      .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
  }, [avisos, vistos]);

  const avisosRef = useRef(avisos);
  avisosRef.current = avisos;

  const marcarVisto = useCallback(
    (ticketId: string) => {
      const actual = vistosRef.current;
      if (!clave || !actual) return;
      // Visto hasta el aviso más nuevo de ese ticket, con la FECHA DEL SERVIDOR. Nunca con el reloj del
      // celular: si el servidor guarda la hora corrida (pasa con PostgreSQL en hora de Colombia y columnas sin
      // zona horaria), comparar con la hora del celular escondía los avisos nuevos por horas.
      const ultimoDelTicket = avisosRef.current
        .filter((a) => a.ticketId === ticketId)
        .reduce((max, a) => Math.max(max, new Date(a.fecha).getTime()), 0);
      const anterior = actual[ticketId] ?? 0;
      if (ultimoDelTicket <= anterior) return; // nada nuevo de este ticket: no hay que guardar nada
      const nuevos = { ...actual, [ticketId]: ultimoDelTicket };
      // Solo se guardan los 40 tickets más recientes (el espacio del celular para esto es pequeño)
      const tickets = Object.entries(nuevos).filter(([k]) => k !== "_desde").sort((a, b) => b[1] - a[1]).slice(0, 40);
      const recortado = { _desde: actual._desde, ...Object.fromEntries(tickets) };
      setVistos(recortado);
      guardarDato(clave, JSON.stringify(recortado));
    },
    [clave]
  );

  return <AvisosContext.Provider value={{ todos: avisos, actualizar: revisar, pendientes, marcarVisto }}>{children}</AvisosContext.Provider>;
}

export function useAvisos() {
  return useContext(AvisosContext);
}
