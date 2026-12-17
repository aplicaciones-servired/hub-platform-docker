import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Ticket } from "../../modelos/Ticket";
import { EtiquetaEstado } from "./EtiquetaEstado";
import { fechaCorta } from "../formato";
import { useTema } from "../tema/Tema";

export function TarjetaTicket({ ticket, usuarioId, alPresionar }: { ticket: Ticket; usuarioId: string; alPresionar: () => void }) {
  const t = useTema();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ticket ${ticket.codigo}, ${ticket.puntoVenta}, ${ticket.etiquetaEstado}`}
      onPress={alPresionar}
      style={({ pressed }) => [
        estilos.tarjeta,
        { backgroundColor: t.superficie, borderColor: t.borde, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={estilos.fila}>
        <Text style={[estilos.codigo, { color: t.marca }]}>{ticket.codigo}</Text>
        <EtiquetaEstado estado={ticket.estado} />
      </View>
      <Text style={[estilos.asunto, { color: t.texto }]} numberOfLines={2}>
        {ticket.asunto}
      </Text>
      <Text style={[estilos.detalle, { color: t.textoSuave }]} numberOfLines={1}>
        {ticket.puntoVenta} · {ticket.tipo}
      </Text>
      <View style={estilos.fila}>
        <Text style={[estilos.detalle, { color: t.textoSuave }]}>{fechaCorta(ticket.creado)}</Text>
        <Text style={[estilos.detalle, { color: t.textoSuave }]} numberOfLines={1}>
          {ticket.asignadoA(usuarioId)}
        </Text>
      </View>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  tarjeta: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 10, gap: 6 },
  fila: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  codigo: { fontSize: 13, fontWeight: "700" },
  asunto: { fontSize: 15, fontWeight: "600" },
  detalle: { fontSize: 12, flexShrink: 1 },
});
