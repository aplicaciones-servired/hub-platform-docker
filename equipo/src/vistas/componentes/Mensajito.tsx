import { StyleSheet, Text, View } from "react-native";
import { useTema } from "../tema/Tema";

/** Aviso de error o de información dentro de una pantalla */
export function Mensajito({ texto, tipo = "error" }: { texto: string; tipo?: "error" | "info" | "exito" }) {
  const t = useTema();
  const color = tipo === "error" ? t.peligro : tipo === "exito" ? t.exito : t.textoSuave;
  return (
    <View accessibilityRole="alert" style={[estilos.caja, { borderColor: color, backgroundColor: t.superficieSuave }]}>
      <Text style={[estilos.texto, { color }]}>{texto}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  caja: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
  texto: { fontSize: 13, lineHeight: 18 },
});
