"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Lock, Send, Pencil, Check, X, CheckCircle2, HelpCircle } from "lucide-react";
import { api } from "@/lib/api";
import IncidentPhoto from "@/components/IncidentPhoto";

// Chat de seguimiento de un ticket (fase 2B).
// Revisa mensajes nuevos cada 5 segundos mientras está abierto.

interface Mensaje {
  id: string;
  tipo: "solicitud" | "mensaje" | "nota_interna" | "solucion" | "observacion"| "aviso";
  autor: string;
  lado: "punto" | "equipo";
  es_mio: boolean;
  interno: boolean;
  requiere_respuesta: boolean;
  texto: string;
  imagenes: string[];
  fecha: string;
  editado: boolean;
}

interface RespuestaChat {
  mensajes: Mensaje[];
  puede_escribir: boolean;
  motivo: string | null;
}

const MAX_FOTOS = 3;
const MAX_MB = 5; // la API no acepta fotos de más de 5 MB
const CADA_CUANTO_MS = 5000;

function formatHora(fecha: string): string {
  const d = new Date(fecha);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("es-CO", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ChatSeguimiento({ incidentId }: { incidentId: string }) {
  const [chat, setChat] = useState<RespuestaChat | null>(null);
  const [errorCarga, setErrorCarga] = useState(false);
  const [texto, setTexto] = useState("");
  const [fotos, setFotos] = useState<File[]>([]);
  const [interno, setInterno] = useState(false);
  const [pedirRespuesta, setPedirRespuesta] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [textoEditado, setTextoEditado] = useState("");

  const finalRef = useRef<HTMLDivElement>(null);
  const archivoRef = useRef<HTMLInputElement>(null);
  const cantidadAnterior = useRef(0);

  const cargar = useCallback(async () => {
    try {
      const data = await api.get<RespuestaChat>(`/incidents/${incidentId}/mensajes`);
      setChat(data);
      setErrorCarga(false);
    } catch {
      setErrorCarga(true);
    }
  }, [incidentId]);

  // Cargar al abrir y revisar mensajes nuevos cada 5 segundos
  useEffect(() => {
    cargar();
    const id = setInterval(cargar, CADA_CUANTO_MS);
    return () => clearInterval(id);
  }, [cargar]);

  // Bajar al último mensaje cuando llega uno nuevo
  useEffect(() => {
    const cantidad = chat?.mensajes.length ?? 0;
    if (cantidad > cantidadAnterior.current) {
      finalRef.current?.scrollIntoView({ behavior: "smooth" });
    }
    cantidadAnterior.current = cantidad;
  }, [chat]);

    const agregarFotos = (nuevas: File[]) => {
    const imagenes = nuevas.filter((f) => f.type.startsWith("image/"));
    const livianas = imagenes.filter((f) => f.size <= MAX_MB * 1024 * 1024);
    if (livianas.length < imagenes.length) {
      setErrorEnvio(`La foto pesa más de ${MAX_MB} MB. Envía una más liviana.`);
    }
    setFotos((actuales) => {
      const todas = [...actuales, ...livianas];
      if (todas.length > MAX_FOTOS) setErrorEnvio(`Máximo ${MAX_FOTOS} fotos por mensaje`);
      return todas.slice(0, MAX_FOTOS);
    });
  };

  const enviar = async () => {
    if (enviando || (!texto.trim() && fotos.length === 0)) return;
    setEnviando(true);
    setErrorEnvio(null);
    try {
      const llaves: string[] = [];
      for (const foto of fotos) {
        const formData = new FormData();
        formData.append("file", foto);
        try {
          const data = await api.upload<{ key: string }>("/upload/incidente", formData);
          if (data.key) llaves.push(data.key);
        } catch {
          throw new Error("No se pudo subir la foto. Intenta de nuevo, o quítala y envía solo el texto.");
        }
      }
      await api.post(`/incidents/${incidentId}/mensajes`, {
        texto: texto.trim(),
        imagenes: llaves.length > 0 ? llaves : undefined,
        interno,
        requiere_respuesta: pedirRespuesta && !interno,
      });
      setTexto("");
      setPedirRespuesta(false);
      setFotos([]);
      setInterno(false);
      await cargar();
    } catch (err) {
      setErrorEnvio(err instanceof Error ? err.message : "No se pudo enviar el mensaje");
    } finally {
      setEnviando(false);
    }
  };

  const guardarEdicion = async (mensajeId: string) => {
    if (!textoEditado.trim()) return;
    try {
      await api.patch(`/incidents/${incidentId}/comments/${mensajeId}`, { texto: textoEditado.trim() });
      setEditandoId(null);
      setTextoEditado("");
      await cargar();
    } catch (err) {
      setErrorEnvio(err instanceof Error ? err.message : "No se pudo editar el mensaje");
    }
  };

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl w-full lg:w-[420px] h-[600px] flex flex-col shadow-[0_20px_60px_rgba(0,0,0,0.15)] overflow-hidden">
      {/* Encabezado */}
      <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-700 bg-[#F8F8FC] dark:bg-gray-950">
        <p className="text-base font-bold text-gray-900 dark:text-white font-inter">Seguimiento</p>
        <p className="text-xs text-gray-500 font-inter">Los mensajes nuevos aparecen solos</p>
      </div>

      {/* Mensajes */}
      <div className="flex-1 overflow-y-auto bg-[#F7F8FB] dark:bg-gray-950 px-4 py-4 space-y-3">
        {!chat && !errorCarga && <p className="text-center text-sm text-gray-500">Cargando mensajes…</p>}
        {errorCarga && !chat && (
          <p className="text-center text-sm text-red-600">No se pudieron cargar los mensajes.</p>
        )}

        {chat?.mensajes.map((m) => {
          // Avisos del sistema (ej. "Tu ticket fue escalado..."): centrados en gris
          if (m.tipo === "aviso") {
            return (
              <div key={m.id} className="flex justify-center">
                <span className="max-w-[90%] rounded-full bg-gray-200 dark:bg-gray-800 px-3 py-1 text-center text-[11px] text-gray-600 dark:text-gray-300">
                  {m.texto} · {formatHora(m.fecha)}
                </span>
              </div>
            );
          }
          const aLaDerecha = m.lado === "equipo";
          const editable = m.es_mio && m.tipo !== "solicitud" && m.tipo !== "solucion" && chat.puede_escribir;
          // Cada fondo claro lleva su versión oscura: en modo oscuro el texto gris se vuelve claro (globals.css)
          const estilo = m.interno
            ? "bg-[#FEF9C3] text-gray-800 border border-[#FDE68A] dark:bg-yellow-900/40 dark:border-yellow-700"
            : m.tipo === "solucion"
              ? "bg-white text-gray-800 border-2 border-green-500 dark:bg-gray-800"
              : aLaDerecha
                ? "bg-[#25207E] text-white"
                : "bg-white text-gray-800 border border-gray-200 dark:bg-gray-800 dark:border-gray-700";

          return (
            <div key={m.id} className={`flex ${aLaDerecha ? "justify-end" : "justify-start"}`}>
              <div className="max-w-[85%]">
                <div className={`flex items-center gap-1.5 mb-1 text-[11px] text-gray-500 ${aLaDerecha ? "justify-end" : ""}`}>
                  {m.interno && <Lock size={11} />}
                  <span className="font-semibold">{m.autor}</span>
                  {m.tipo === "solicitud" && <span>· Solicitud</span>}
                  {m.interno && <span>· Nota interna</span>}
                  {m.requiere_respuesta && <span className="text-orange-600 dark:text-orange-400 font-semibold">· Pide respuesta</span>}
                  {m.tipo === "solucion" && (
                    <span className="flex items-center gap-1 text-green-600 dark:text-green-400 font-semibold">
                      · <CheckCircle2 size={11} /> Solución
                    </span>
                  )}
                </div>

                <div className={`rounded-2xl px-3.5 py-2.5 text-sm ${estilo}`}>
                  {editandoId === m.id ? (
                    <div>
                      <textarea
                        value={textoEditado}
                        onChange={(e) => setTextoEditado(e.target.value)}
                        rows={3}
                        className="w-full p-2 text-sm rounded border border-gray-300 text-gray-800 resize-none dark:bg-gray-900 dark:border-gray-600"
                      />
                      <div className="flex justify-end gap-2 mt-2">
                        <button
                          onClick={() => setEditandoId(null)}
                          className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-gray-200 text-gray-700 dark:bg-gray-700"
                        >
                          <X size={12} /> Cancelar
                        </button>
                        <button
                          onClick={() => guardarEdicion(m.id)}
                          className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-green-600 text-white"
                        >
                          <Check size={12} /> Guardar
                        </button>
                      </div>
                    </div>
                  ) : (
                    m.texto && <p className="whitespace-pre-wrap break-words">{m.texto}</p>
                  )}

                  {m.imagenes.length > 0 && (
                    <div className="flex gap-2 mt-2 flex-wrap">
                      {m.imagenes.map((llave, i) => (
                        <IncidentPhoto key={llave} imageKey={llave} alt={`Foto ${i + 1}`} />
                      ))}
                    </div>
                  )}
                </div>

                <div className={`flex items-center gap-2 mt-1 text-[10px] text-gray-400 ${aLaDerecha ? "justify-end" : ""}`}>
                  <span>{formatHora(m.fecha)}</span>
                  {m.editado && <span className="italic">(editado)</span>}
                  {editable && editandoId !== m.id && (
                    <button
                      onClick={() => {
                        setEditandoId(m.id);
                        setTextoEditado(m.texto);
                      }}
                      title="Editar mensaje"
                      className="p-0.5 rounded hover:bg-gray-200"
                    >
                      <Pencil size={11} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={finalRef} />
      </div>

      {/* Barra para escribir */}
      {chat && !chat.puede_escribir ? (
        <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-700 text-center text-sm text-gray-500 bg-gray-50 dark:bg-gray-900">
          {chat.motivo}
        </div>
      ) : (
        <div className="border-t border-gray-200 dark:border-gray-700 p-3 space-y-2">
          {errorEnvio && <p className="text-xs text-red-600">{errorEnvio}</p>}

          {fotos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {fotos.map((f, i) => (
                <span key={i} className="flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700 dark:bg-gray-800">
                  {f.name}
                  <button onClick={() => setFotos(fotos.filter((_, j) => j !== i))} aria-label="Quitar foto">
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {/* Por defecto el mensaje es para el punto e informativo. Cada botón se marca o desmarca:
                gris = apagado, naranja = activado. El nombre no cambia. */}
            <button
              type="button"
              aria-pressed={interno}
              title="Si está activado, el punto no ve el mensaje: solo el equipo"
              onClick={() => setInterno(!interno)}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border ${
                interno
                  ? "bg-orange-50 border-orange-300 text-orange-700 dark:bg-orange-950/40 dark:border-orange-700 dark:text-orange-300"
                  : "bg-white border-gray-200 text-gray-500 dark:bg-gray-900 dark:border-gray-700 dark:text-gray-400"
              }`}
            >
              <Lock size={12} />
              Nota interna
            </button>
            {!interno && (
              <button
                type="button"
                aria-pressed={pedirRespuesta}
                title="Si está activado, el punto recibe un aviso y puede responder (hasta 3 mensajes)"
                onClick={() => setPedirRespuesta(!pedirRespuesta)}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border ${
                  pedirRespuesta
                    ? "bg-orange-50 border-orange-300 text-orange-700 dark:bg-orange-950/40 dark:border-orange-700 dark:text-orange-300"
                    : "bg-white border-gray-200 text-gray-500 dark:bg-gray-900 dark:border-gray-700 dark:text-gray-400"
                }`}
              >
                <HelpCircle size={12} />
                Pedir respuesta al punto
              </button>
            )}
          </div>

          <div className="flex items-end gap-2">
            <input
              ref={archivoRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                agregarFotos(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
            <button
              onClick={() => archivoRef.current?.click()}
              disabled={fotos.length >= MAX_FOTOS}
              title="Adjuntar foto"
              className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl border border-gray-200 text-gray-600 disabled:opacity-40 dark:border-gray-700"
            >
              <Camera size={18} />
            </button>
            <textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  enviar();
                }
              }}
              onPaste={(e) => {
                const pegadas = Array.from(e.clipboardData.files);
                if (pegadas.length > 0) {
                  e.preventDefault();
                  agregarFotos(pegadas);
                }
              }}
              rows={1}
              placeholder="Escribe un mensaje…"
              className="flex-1 min-h-[44px] max-h-32 px-3 py-2.5 rounded-xl border border-gray-200 text-sm outline-none resize-none dark:bg-gray-900 dark:border-gray-700 dark:text-white"
            />
            <button
              onClick={enviar}
              disabled={enviando || (!texto.trim() && fotos.length === 0)}
              title="Enviar"
              className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl bg-[#25207E] text-white disabled:opacity-40"
            >
              <Send size={18} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}