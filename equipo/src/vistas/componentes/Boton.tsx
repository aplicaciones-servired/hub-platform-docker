import { ActivityIndicator, Pressable, StyleSheet, Text, type ViewStyle } from "react-native";
import { useTema } from "../tema/Tema";

interface Props {
  texto: string;
  alPresionar: () => void;
  variante?: "principal" | "secundario" | "peligro";
  cargando?: boolean;
  deshabilitado?: boolean;
  estilo?: ViewStyle;
}

export function Boton({ texto, alPresionar, variante = "principal", cargando, deshabilitado, estilo }: Props) {
  const t = useTema();
  const fondo = variante === "principal" ? t.marca : variante === "peligro" ? t.peligro : t.superficie;
  const color = variante === "secundario" ? t.texto : t.textoSobreMarca;
  const inactivo = deshabilitado || cargando;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactivo, busy: cargando }}
      onPress={alPresionar}
      disabled={inactivo}
      style={({ pressed }) => [
        estilos.boton,
        { backgroundColor: fondo, opacity: inactivo ? 0.6 : pressed ? 0.85 : 1 },
        variante === "secundario" && { borderWidth: 1, borderColor: t.borde },
        estilo,
      ]}
    >
      {cargando ? <ActivityIndicator color={color} /> : <Text style={[estilos.texto, { color }]}>{texto}</Text>}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  boton: { minHeight: 48, borderRadius: 12, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  texto: { fontSize: 15, fontWeight: "600" },
});
