import { useCallback, useEffect, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator } from "react-native";
import { MessageCircle, RefreshCw, Send, CheckCircle2 } from "lucide-react-native";
import { api } from "../services/api";
import { subirFotos } from "../services/subirFotos";
import { logger } from "../services/logger";
import { formatDate } from "../lib/format";
import IncidentPhoto from "./IncidentPhoto";
import FotosSelector from "./FotosSelector";
import { useActualizacionAutomatica, siCambio } from "../hooks/useActualizacionAutomatica";

// Un mensaje del chat del ticket, tal como lo manda el backend (GET /incidents/:id/mensajes)
interface Mensaje {
  id: string;
  tipo: "solicitud" | "mensaje" | "nota_interna" | "solucion" | "observacion" | "aviso";
  autor: string;
  lado: "punto" | "equipo";
  requiere_respuesta: boolean;
  texto: string;
  imagenes: string[];
  fecha: string;
  editado: boolean;
}

interface RespuestaChat {
  mensajes: Mensaje[];
  puede_escribir: boolean;
  motivo: string | null;          // Por qué no puede escribir (si no puede)
  mensajes_restantes: number | null; // Cuántos mensajes le quedan al punto
}

interface ChatTicketProps {
  ticketId: string;
  onEnviado?: () => void; // Para recargar el detalle después de enviar
}

const AZUL = "#25207E";

// Chat de seguimiento del ticket para el punto:
// el punto escribe solo cuando el equipo le pide respuesta, y máximo 3 mensajes seguidos.
export default function ChatTicket({ ticketId, onEnviado }: ChatTicketProps) {
  const [chat, setChat] = useState<RespuestaChat | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [texto, setTexto] = useState("");
  const [fotos, setFotos] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState("");

  const cargar = useCallback(() => {
    setError("");
    return api
      .get<RespuestaChat>(`/incidents/${ticketId}/mensajes`)
      .then((nuevo) => setChat(siCambio<RespuestaChat | null>(nuevo)))
      .catch((err) => {
        logger.error("Chat: error cargando mensajes", { error: (err as Error).message });
        setError("No se pudo cargar el seguimiento.");
      })
      .finally(() => setCargando(false));
  }, [ticketId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Mensajes nuevos cada 15 s y al llegar una notificación. Lo que el punto está escribiendo
  // (texto y fotos) está en su propio estado, así que actualizar la lista no lo borra.
  // Mientras envía, no se actualiza.
  useActualizacionAutomatica(cargar, { pausado: enviando });

  const enviar = async () => {
    if (!texto.trim() && fotos.length === 0) return;
    setEnviando(true);
    setErrorEnvio("");
    try {
      const imagenes = fotos.length > 0 ? await subirFotos(fotos) : undefined;
      await api.post(`/incidents/${ticketId}/mensajes`, { texto: texto.trim(), imagenes });
      setTexto("");
      setFotos([]);
      await cargar();
      onEnviado?.();
    } catch (err) {
      setErrorEnvio(err instanceof Error ? err.message : "No se pudo enviar el mensaje");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <View className="bg-white rounded-2xl border border-gray-200 p-5">
      <View className="flex-row items-center justify-between mb-4">
        <View className="flex-row items-center gap-2">
          <MessageCircle size={18} color={AZUL} strokeWidth={2} />
          <Text className="text-base font-bold text-[#1F2937] font-inter">Seguimiento</Text>
        </View>
        <TouchableOpacity
          onPress={() => {
            setCargando(true);
            cargar();
          }}
          accessibilityRole="button"
          accessibilityLabel="Actualizar el seguimiento"
          className="flex-row items-center gap-1 px-2 py-1"
        >
          <RefreshCw size={14} color={AZUL} strokeWidth={2} />
          <Text className="text-[13px] font-semibold font-inter" style={{ color: AZUL }}>
            Actualizar
          </Text>
        </TouchableOpacity>
      </View>

      {cargando && !chat ? (
        <ActivityIndicator color={AZUL} />
      ) : error ? (
        <Text className="text-sm text-[#EF4444] font-inter">{error}</Text>
      ) : (
        <>
          {chat?.mensajes.map((m) => (
            <Burbuja key={m.id} mensaje={m} />
          ))}

          {/* Escribir: solo si el equipo le pidió respuesta */}
          {chat?.puede_escribir ? (
            <View className="mt-2 border-t border-gray-100 pt-4">
              <Text className="text-[13px] font-semibold text-[#B45309] font-inter mb-2">
                Te pidieron una respuesta.
                {chat.mensajes_restantes !== null
                  ? ` Te ${chat.mensajes_restantes === 1 ? "queda 1 mensaje" : `quedan ${chat.mensajes_restantes} mensajes`}.`
                  : ""}
              </Text>
              <TextInput
                value={texto}
                onChangeText={setTexto}
                placeholder="Escribe tu respuesta..."
                multiline
                maxLength={5000}
                editable={!enviando}
                className="min-h-[80px] rounded-xl border border-gray-300 bg-[#F9FAFB] px-3 py-2 text-[15px] font-inter text-[#1F2937]"
                style={{ textAlignVertical: "top" }}
              />
              <View className="mt-3">
                <FotosSelector fotos={fotos} onChange={setFotos} />
              </View>
              {errorEnvio ? <Text className="text-xs text-red-500 font-inter mt-1">{errorEnvio}</Text> : null}
              <TouchableOpacity
                onPress={enviar}
                disabled={enviando || (!texto.trim() && fotos.length === 0)}
                accessibilityRole="button"
                className="mt-3 flex-row items-center justify-center gap-2 rounded-xl py-3"
                style={{
                  backgroundColor: AZUL,
                  opacity: enviando || (!texto.trim() && fotos.length === 0) ? 0.5 : 1,
                }}
              >
                {enviando ? <ActivityIndicator color="#FFFFFF" /> : <Send size={16} color="#FFFFFF" strokeWidth={2} />}
                <Text className="text-white font-semibold font-inter">{enviando ? "Enviando..." : "Enviar respuesta"}</Text>
              </TouchableOpacity>
            </View>
          ) : chat?.motivo ? (
            <View className="mt-2 rounded-xl bg-gray-50 p-3">
              <Text className="text-[13px] text-[#6B7280] font-inter text-center">{chat.motivo}</Text>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

// Cómo se ve cada mensaje: avisos centrados, solución en verde, el punto a la derecha y el equipo a la izquierda
function Burbuja({ mensaje: m }: { mensaje: Mensaje }) {
  if (m.tipo === "aviso") {
    return (
      <View className="items-center my-2">
        <View className="rounded-full bg-gray-100 px-3 py-1.5" style={{ maxWidth: "90%" }}>
          <Text className="text-[12px] text-[#4B5563] font-inter text-center">{m.texto}</Text>
        </View>
        <Text className="text-[10px] text-[#9CA3AF] font-inter mt-1">{formatDate(m.fecha)}</Text>
      </View>
    );
  }

  if (m.tipo === "solucion") {
    return (
      <View className="my-2 rounded-xl border border-green-200 bg-green-50 p-3">
        <View className="flex-row items-center gap-1.5 mb-1">
          <CheckCircle2 size={15} color="#15803D" strokeWidth={2.5} />
          <Text className="text-[13px] font-bold text-[#15803D] font-inter">Solución · {m.autor}</Text>
        </View>
        <Text className="text-sm text-[#1F2937] font-inter leading-relaxed">{m.texto}</Text>
        {/* Fotos que el técnico o desarrollador adjuntó al resolver */}
        {m.imagenes?.length > 0 ? (
          <View className="flex-row flex-wrap gap-2 mt-2">
            {m.imagenes.map((key) => (
              <IncidentPhoto key={key} imageKey={key} style={{ width: 110, height: 110, borderRadius: 8, backgroundColor: "#E5E7EB" }} />
            ))}
          </View>
        ) : null}
        <Text className="text-[10px] text-[#6B7280] font-inter mt-1">{formatDate(m.fecha)}</Text>
      </View>
    );
  }

  const delPunto = m.lado === "punto";
  return (
    <View className={`my-1.5 ${delPunto ? "items-end" : "items-start"}`}>
      <Text className="text-[11px] text-[#6B7280] font-inter mb-0.5 mx-1">
        {delPunto ? (m.tipo === "solicitud" ? "Tu reporte" : "Tú") : m.autor}
      </Text>
      <View
        className="rounded-2xl px-3 py-2"
        style={{
          maxWidth: "85%",
          backgroundColor: delPunto ? AZUL : "#F3F4F6",
          borderWidth: m.requiere_respuesta ? 1.5 : 0,
          borderColor: "#F59E0B",
        }}
      >
        {m.requiere_respuesta ? (
          <Text className="text-[11px] font-bold text-[#B45309] font-inter mb-1">Te pide respuesta</Text>
        ) : null}
        {m.texto ? (
          <Text className="text-sm font-inter leading-relaxed" style={{ color: delPunto ? "#FFFFFF" : "#1F2937" }}>
            {m.texto}
          </Text>
        ) : null}
        {m.imagenes.length > 0 ? (
          <View className="flex-row flex-wrap gap-2 mt-2">
            {m.imagenes.map((key) => (
              <IncidentPhoto key={key} imageKey={key} style={{ width: 110, height: 110, borderRadius: 8, backgroundColor: "#E5E7EB" }} />
            ))}
          </View>
        ) : null}
      </View>
      <Text className="text-[10px] text-[#9CA3AF] font-inter mt-0.5 mx-1">
        {formatDate(m.fecha)}
        {m.editado ? " · editado" : ""}
      </Text>
    </View>
  );
}
