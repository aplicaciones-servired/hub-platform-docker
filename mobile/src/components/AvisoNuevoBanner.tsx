import { Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { BellRing, ChevronRight } from "lucide-react-native";
import { useAvisos } from "../contexts/AvisosContext";

/**
 * Aviso verde debajo del encabezado: "te llegó algo nuevo".
 * No se va solo: se queda hasta que el punto entra al detalle de ese ticket. Si lo toca, lo lleva al ticket.
 * `ticketActual`: en el detalle de un ticket, sus avisos no se muestran (ya lo está viendo).
 */
export default function AvisoNuevoBanner({ ticketActual }: { ticketActual?: string }) {
  const { pendientes } = useAvisos();
  const router = useRouter();

  const lista = pendientes.filter((a) => a.ticketId !== ticketActual);
  if (lista.length === 0) return null;

  const tickets = [...new Set(lista.map((a) => a.ticketId))];
  const ultimo = lista[0];
  const titulo =
    tickets.length > 1
      ? `Tienes mensajes nuevos en ${tickets.length} tickets`
      : ultimo.tipo === "pide_respuesta"
        ? "Te piden una respuesta"
        : ultimo.tipo === "resuelto"
          ? "Tu ticket fue resuelto"
          : ultimo.tipo === "escalado"
            ? "Tu ticket pasó al Área de Desarrollo"
            : "Tienes un mensaje nuevo";

  return (
    <TouchableOpacity
      onPress={() => router.push(`/incidente/${ultimo.ticketId}`)}
      accessibilityRole="button"
      accessibilityLabel={`${titulo}. Toca para abrir el ticket`}
      activeOpacity={0.8}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        marginHorizontal: 16,
        marginTop: 10,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 12,
        backgroundColor: "#DCFCE7",
        borderWidth: 1,
        borderColor: "#86EFAC",
      }}
    >
      <BellRing size={20} color="#15803D" strokeWidth={2.2} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, color: "#14532D", fontFamily: "Inter_700Bold", fontWeight: "700" }}>{titulo}</Text>
        <Text numberOfLines={2} style={{ fontSize: 13, color: "#166534", fontFamily: "Inter_400Regular", marginTop: 1 }}>
          {tickets.length > 1 ? "Toca para ver el más reciente." : ultimo.texto}
        </Text>
      </View>
      <ChevronRight size={18} color="#15803D" />
    </TouchableOpacity>
  );
}
