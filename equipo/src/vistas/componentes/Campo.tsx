import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { useTema } from "../tema/Tema";

interface Props extends TextInputProps {
  etiqueta: string;
}

export function Campo({ etiqueta, style, ...resto }: Props) {
  const t = useTema();
  return (
    <View style={estilos.contenedor}>
      <Text style={[estilos.etiqueta, { color: t.texto }]}>{etiqueta}</Text>
      <TextInput
        placeholderTextColor={t.textoSuave}
        style={[estilos.entrada, { backgroundColor: t.superficie, borderColor: t.borde, color: t.texto }, style]}
        {...resto}
      />
    </View>
  );
}

const estilos = StyleSheet.create({
  contenedor: { marginBottom: 14 },
  etiqueta: { fontSize: 13, fontWeight: "600", marginBottom: 6 },
  entrada: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 15 },
});
