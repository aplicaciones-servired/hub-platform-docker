import { useCallback } from "react";
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useNuevoTicket } from "../../controladores/NuevoTicketControlador";
import { CATEGORIAS, GRUPOS } from "../../constantes/categorias";
import type { Ticket } from "../../modelos/Ticket";
import { Campo } from "../../vistas/componentes/Campo";
import { Boton } from "../../vistas/componentes/Boton";
import { Mensajito } from "../../vistas/componentes/Mensajito";
import { useTema } from "../../vistas/tema/Tema";

/** Texto de error debajo de un campo */
function ErrorCampo({ texto }: { texto?: string }) {
  const t = useTema();
  if (!texto) return null;
  return <Text style={[estilos.errorCampo, { color: t.peligro }]}>{texto}</Text>;
}

/**
 * "Nuevo ticket" desde la app del técnico, con los mismos campos que el panel:
 * código del punto (el nombre se llena solo), quién reporta, cédula, teléfono, tipo de problema,
 * descripción y hasta 3 fotos. El ticket queda asignado al técnico y En proceso, listo para "Iniciar ruta".
 */
export default function NuevoTicketPantalla() {
  const t = useTema();
  const alCrear = useCallback((ticket: Ticket) => {
    router.replace({ pathname: "/ticket/[id]", params: { id: ticket.id } });
  }, []);
  const n = useNuevoTicket(alCrear);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.fondo }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        <Text style={[estilos.ayuda, { color: t.textoSuave }]}>
          El ticket queda a nombre del punto, asignado a ti y En proceso.
        </Text>

        {/* Punto de venta: el nombre se llena solo con el código */}
        <Campo
          etiqueta="Código del punto"
          placeholder="Ej: 315"
          value={n.form.codigo}
          onChangeText={(v) => n.cambiar("codigo", v)}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <ErrorCampo texto={n.errores.codigo} />
        {n.sugerencias.length > 0 && (
          <View style={[estilos.sugerencias, { borderColor: t.borde, backgroundColor: t.superficie }]}>
            {n.sugerencias.map((s) => (
              <Pressable
                key={s.documento}
                accessibilityRole="button"
                onPress={() => n.elegirSucursal(s)}
                style={[estilos.sugerencia, { borderColor: t.borde }]}
              >
                <Text style={{ color: t.texto, fontWeight: "700" }}>{s.documento}</Text>
                <Text style={{ color: t.textoSuave, flex: 1 }} numberOfLines={1}>
                  {s.nombre}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        <View style={[estilos.punto, { backgroundColor: t.superficieSuave, borderColor: t.borde }]}>
          <Text style={[estilos.etiqueta, { color: t.textoSuave }]}>Nombre del punto</Text>
          {n.buscando ? (
            <ActivityIndicator color={t.marca} style={{ alignSelf: "flex-start" }} />
          ) : (
            <Text style={{ color: n.punto ? t.texto : t.textoSuave, fontSize: 15, fontWeight: n.punto ? "700" : "400" }}>
              {n.punto || "Se llena solo con el código"}
            </Text>
          )}
        </View>

        <Campo etiqueta="Nombre de quien reporta" placeholder="Quién reporta" value={n.form.solicitante} onChangeText={(v) => n.cambiar("solicitante", v)} />
        <ErrorCampo texto={n.errores.solicitante} />
        <Campo
          etiqueta="Cédula de quien reporta"
          placeholder="Cédula"
          keyboardType="number-pad"
          value={n.form.cedula}
          onChangeText={(v) => n.cambiar("cedula", v.replace(/\D/g, ""))}
        />
        <ErrorCampo texto={n.errores.cedula} />
        <Campo
          etiqueta="Teléfono (opcional)"
          placeholder="Número de contacto"
          keyboardType="phone-pad"
          value={n.form.telefono}
          onChangeText={(v) => n.cambiar("telefono", v.replace(/\D/g, ""))}
        />
        <ErrorCampo texto={n.errores.telefono} />

        {/* Tipo de problema: agrupado igual que en el panel */}
        <Text style={[estilos.etiquetaCampo, { color: t.texto }]}>Tipo de problema</Text>
        {GRUPOS.map((g) => (
          <View key={g.id} style={{ marginBottom: 10 }}>
            <Text style={[estilos.grupo, { color: t.textoSuave }]}>{g.label}</Text>
            <View style={estilos.fichas}>
              {CATEGORIAS.filter((c) => c.grupo === g.id).map((c) => {
                const elegida = n.form.categoria === c.codigo;
                return (
                  <Pressable
                    key={c.codigo}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: elegida }}
                    onPress={() => n.cambiar("categoria", c.codigo)}
                    style={[
                      estilos.ficha,
                      { borderColor: elegida ? t.marca : t.borde, backgroundColor: elegida ? t.marca : t.superficie },
                    ]}
                  >
                    <Text style={{ color: elegida ? t.textoSobreMarca : t.texto, fontSize: 13 }}>{c.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
        <ErrorCampo texto={n.errores.categoria} />

        <Campo
          etiqueta="Descripción"
          placeholder="Describe el problema..."
          multiline
          value={n.form.descripcion}
          onChangeText={(v) => n.cambiar("descripcion", v)}
          style={{ minHeight: 110, paddingTop: 12, textAlignVertical: "top" }}
        />
        <ErrorCampo texto={n.errores.descripcion} />

        {/* Fotos (opcional, hasta 3) */}
        <Text style={[estilos.etiquetaCampo, { color: t.texto }]}>
          Fotos (opcional, hasta {n.maxFotos})
        </Text>
        <View style={estilos.fotos}>
          {n.fotos.map((f) => (
            <View key={f.uri}>
              <Image source={{ uri: f.uri }} style={estilos.foto} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Quitar foto"
                onPress={() => n.quitarFoto(f.uri)}
                style={[estilos.quitar, { backgroundColor: t.peligro }]}
              >
                <Ionicons name="close" size={14} color="#FFFFFF" />
              </Pressable>
            </View>
          ))}
        </View>
        {n.fotos.length < n.maxFotos && (
          <View style={estilos.botonesFoto}>
            <Boton texto="Tomar foto" variante="secundario" alPresionar={() => n.agregarFotos(true)} estilo={{ flex: 1 }} />
            <Boton texto="Galería" variante="secundario" alPresionar={() => n.agregarFotos(false)} estilo={{ flex: 1 }} />
          </View>
        )}

        {n.error && <Mensajito texto={n.error} />}
        <Boton texto="Crear ticket" alPresionar={n.crear} cargando={n.enviando} estilo={{ marginTop: 8 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, paddingBottom: 40 },
  ayuda: { fontSize: 13, marginBottom: 14 },
  etiqueta: { fontSize: 12, fontWeight: "600", marginBottom: 4 },
  etiquetaCampo: { fontSize: 13, fontWeight: "600", marginBottom: 8 },
  errorCampo: { fontSize: 12, marginTop: -8, marginBottom: 12 },
  sugerencias: { borderWidth: 1, borderRadius: 12, marginTop: -6, marginBottom: 12, overflow: "hidden" },
  sugerencia: { flexDirection: "row", gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  punto: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 14 },
  grupo: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 },
  fichas: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  ficha: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  fotos: { flexDirection: "row", gap: 10, marginBottom: 10 },
  foto: { width: 84, height: 84, borderRadius: 10 },
  quitar: { position: "absolute", top: -6, right: -6, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  botonesFoto: { flexDirection: "row", gap: 10, marginBottom: 14 },
});
