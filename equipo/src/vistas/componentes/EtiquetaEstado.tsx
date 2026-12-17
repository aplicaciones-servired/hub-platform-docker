import { StyleSheet, Text, View } from "react-native";
import { ETIQUETA_ESTADO, type EstadoTicket } from "../../modelos/Ticket";
import { useTema } from "../tema/Tema";

export function EtiquetaEstado({ estado }: { estado: EstadoTicket }) {
  const c = useTema().estados[estado];
  return (
    <View style={[estilos.chip, { backgroundColor: c.fondo }]}>
      <Text style={[estilos.texto, { color: c.texto }]}>{ETIQUETA_ESTADO[estado]}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  chip: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  texto: { fontSize: 12, fontWeight: "600" },
});
