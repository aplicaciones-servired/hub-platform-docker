import { useCallback, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useMisVisitas } from "../../controladores/VisitaControlador";
import { useTema } from "../tema/Tema";

/** Lista corta de los tickets de ruta del técnico (se resuelven en el punto). Toca uno para abrir su ticket. */
export function MisVisitas() {
  const t = useTema();
  const { visitas, recargar } = useMisVisitas();
  const recargarRef = useRef(recargar);
  recargarRef.current = recargar;

  // Al volver de un ticket, se actualiza
  useFocusEffect(
    useCallback(() => {
      recargarRef.current();
    }, [])
  );

  if (visitas.length === 0) return null;

  return (
    <View style={[estilos.caja, { backgroundColor: t.superficie, borderColor: t.borde }]}>
      <Text style={[estilos.titulo, { color: t.texto }]}>Mis rutas ({visitas.length})</Text>
      {visitas.map((v) => (
        <Pressable
          key={v.id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: v.ticketId } })}
          style={({ pressed }) => [estilos.fila, { borderColor: t.borde, opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons
            name={v.estado === "enviado" ? "location-outline" : v.estado === "en_ruta" ? "car-outline" : "construct-outline"}
            size={22}
            color={t.marca}
          />
          <View style={{ flex: 1 }}>
            <Text style={[estilos.punto, { color: t.texto }]} numberOfLines={1}>
              {v.puntoVenta}
            </Text>
            <Text style={{ color: t.textoSuave, fontSize: 13 }} numberOfLines={1}>
              {v.etiqueta} · {v.descripcion}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={t.textoSuave} />
        </Pressable>
      ))}
    </View>
  );
}

const estilos = StyleSheet.create({
  caja: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 6, marginBottom: 12 },
  titulo: { fontSize: 15, fontWeight: "700", marginBottom: 2 },
  fila: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: 1 },
  punto: { fontSize: 15, fontWeight: "600" },
});
