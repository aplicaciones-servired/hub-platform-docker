import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { MensajesServicio, type Conversacion } from "../servicios/MensajesServicio";
import { FotosServicio, type FotoLocal } from "../servicios/FotosServicio";
import { CHAT_CADA_MS, MAX_FOTOS } from "../config";

/** Controla el chat de Seguimiento: lo refresca solo cada pocos segundos y envía mensajes con fotos */
export function useChat(ticketId: string) {
  const mensajes = useMemo(() => new MensajesServicio(), []);
  const fotosServicio = useMemo(() => new FotosServicio(), []);
  const [conversacion, setConversacion] = useState<Conversacion | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [fotos, setFotos] = useState<FotoLocal[]>([]);
  const [notaInterna, setNotaInterna] = useState(false);
  const [pedirRespuesta, setPedirRespuesta] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const activo = useRef(true);

  const cargar = useCallback(async () => {
    try {
      const c = await mensajes.listar(ticketId);
      if (activo.current) {
        setConversacion(c);
        setErrorCarga(null);
      }
    } catch (err) {
      if (activo.current) setErrorCarga((err as Error).message);
    }
  }, [mensajes, ticketId]);

  // Refresca cada pocos segundos, pero solo con la app en primer plano (no gasta datos ni batería)
  useEffect(() => {
    activo.current = true;
    cargar();
    let intervalo: ReturnType<typeof setInterval> | null = setInterval(cargar, CHAT_CADA_MS);
    const sub = AppState.addEventListener("change", (estado) => {
      if (estado === "active") {
        cargar();
        if (!intervalo) intervalo = setInterval(cargar, CHAT_CADA_MS);
      } else if (intervalo) {
        clearInterval(intervalo);
        intervalo = null;
      }
    });
    return () => {
      activo.current = false;
      if (intervalo) clearInterval(intervalo);
      sub.remove();
    };
  }, [cargar]);

  const agregarFotos = useCallback(
    async (desdeCamara: boolean) => {
      setErrorEnvio(null);
      try {
        const nuevas = await fotosServicio.elegir(desdeCamara, MAX_FOTOS - fotos.length);
        setFotos((previas) => [...previas, ...nuevas].slice(0, MAX_FOTOS));
      } catch (err) {
        setErrorEnvio((err as Error).message);
      }
    },
    [fotosServicio, fotos.length]
  );

  const quitarFoto = useCallback((uri: string) => setFotos((previas) => previas.filter((f) => f.uri !== uri)), []);

  const alternarNota = useCallback(() => {
    setNotaInterna((n) => !n);
    setPedirRespuesta(false); // una nota interna no se le pide al punto
  }, []);

  const enviar = useCallback(async () => {
    if (!texto.trim() && fotos.length === 0) return;
    setEnviando(true);
    setErrorEnvio(null);
    try {
      const llaves = await fotosServicio.subir(fotos);
      await mensajes.enviar(ticketId, { texto, fotos: llaves, interno: notaInterna, pedirRespuesta });
      setTexto("");
      setFotos([]);
      setPedirRespuesta(false);
      await cargar();
    } catch (err) {
      setErrorEnvio((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }, [texto, fotos, fotosServicio, mensajes, ticketId, notaInterna, pedirRespuesta, cargar]);

  return {
    conversacion,
    errorCarga,
    texto,
    setTexto,
    fotos,
    agregarFotos,
    quitarFoto,
    notaInterna,
    alternarNota,
    pedirRespuesta,
    alternarPedirRespuesta: () => setPedirRespuesta((p) => !p),
    enviando,
    errorEnvio,
    enviar,
    puedeEnviar: !enviando && (texto.trim().length > 0 || fotos.length > 0),
    recargar: cargar,
  };
}
