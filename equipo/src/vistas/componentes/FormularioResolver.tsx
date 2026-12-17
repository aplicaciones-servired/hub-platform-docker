import { useState } from "react";
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { useDetalleTicket } from "../../controladores/DetalleTicketControlador";
import { FotosServicio, type FotoLocal } from "../../servicios/FotosServicio";
import { Boton } from "../../vistas/componentes/Boton";
import { Mensajito } from "../../vistas/componentes/Mensajito";
import { useTema } from "../../vistas/tema/Tema";
import { MAX_FOTOS } from "../../config";

const fotosServicio = new FotosServicio();

interface Props {
  visible: boolean;
  alCerrar: () => void;
  detalle: ReturnType<typeof useDetalleTicket>;
}

/** Resolver el ticket: la solución es obligatoria y se pueden adjuntar hasta 3 fotos.
 *  Usa el mismo controlador del detalle, así al resolver el detalle se actualiza solo. */
export function FormularioResolver({ visible, alCerrar, detalle }: Props) {
  const t = useTema();
  const [solucion, setSolucion] = useState("");
  const [fotos, setFotos] = useState<FotoLocal[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function agregar(desdeCamara: boolean) {
    setError(null);
    try {
      const nuevas = await fotosServicio.elegir(desdeCamara, MAX_FOTOS - fotos.length);
      setFotos((previas) => [...previas, ...nuevas].slice(0, MAX_FOTOS));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function resolver() {
    if (solucion.trim().length < 5) {
      setError("Describe la solución (mínimo 5 caracteres).");
      return;
    }
    setError(null);
    if (await detalle.resolver(solucion, fotos)) {
      setSolucion("");
      setFotos([]);
      alCerrar();
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={alCerrar}>
    <SafeAreaView style={{ flex: 1, backgroundColor: t.fondo }}>
    <View style={[estilos.barra, { borderColor: t.borde, backgroundColor: t.superficie }]}>
      <Text style={[estilos.tituloBarra, { color: t.texto }]}>Resolver ticket</Text>
    </View>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        {detalle.ticket && (
          <Text style={[estilos.ticket, { color: t.textoSuave }]}>
            {detalle.ticket.codigo} · {detalle.ticket.puntoVenta}
          </Text>
        )}
        {(error || detalle.error) && <Mensajito texto={(error ?? detalle.error)!} />}

        <Text style={[estilos.etiqueta, { color: t.texto }]}>¿Qué se hizo para solucionarlo?</Text>
        <TextInput
          value={solucion}
          onChangeText={setSolucion}
          multiline
          placeholder="Ej.: Se cambió el cable USB de la impresora y quedó imprimiendo."
          placeholderTextColor={t.textoSuave}
          style={[estilos.area, { color: t.texto, borderColor: t.borde, backgroundColor: t.superficie }]}
          accessibilityLabel="Solución"
          maxLength={5000}
        />
        <Text style={[estilos.ayuda, { color: t.textoSuave }]}>El punto de venta verá esta solución en su chat.</Text>

        <Text style={[estilos.etiqueta, { color: t.texto, marginTop: 18 }]}>Fotos (opcional, máximo {MAX_FOTOS})</Text>
        <View style={estilos.fotos}>
          {fotos.map((f) => (
            <View key={f.uri}>
              <Image source={{ uri: f.uri }} style={[estilos.foto, { borderColor: t.borde }]} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Quitar foto"
                onPress={() => setFotos((p) => p.filter((x) => x.uri !== f.uri))}
                style={[estilos.quitar, { backgroundColor: t.peligro }]}
              >
                <Ionicons name="close" size={14} color="#FFFFFF" />
              </Pressable>
            </View>
          ))}
          {fotos.length < MAX_FOTOS && (
            <>
              <Agregar icono="camera-outline" texto="Cámara" alPresionar={() => agregar(true)} />
              <Agregar icono="image-outline" texto="Galería" alPresionar={() => agregar(false)} />
            </>
          )}
        </View>

        <View style={{ gap: 10, marginTop: 24 }}>
          <Boton texto="Resolver ticket" alPresionar={resolver} cargando={detalle.ocupado} deshabilitado={!detalle.ticket} />
          <Boton texto="Cancelar" variante="secundario" alPresionar={alCerrar} deshabilitado={detalle.ocupado} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
    </SafeAreaView>
    </Modal>
  );
}

function Agregar({ icono, texto, alPresionar }: { icono: keyof typeof Ionicons.glyphMap; texto: string; alPresionar: () => void }) {
  const t = useTema();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Agregar foto desde ${texto.toLowerCase()}`}
      onPress={alPresionar}
      style={[estilos.foto, estilos.agregar, { borderColor: t.borde, backgroundColor: t.superficie }]}
    >
      <Ionicons name={icono} size={22} color={t.textoSuave} />
      <Text style={{ color: t.textoSuave, fontSize: 12 }}>{texto}</Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  barra: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  tituloBarra: { fontSize: 17, fontWeight: "700" },
  contenido: { padding: 16, paddingBottom: 40 },
  ticket: { fontSize: 13, marginBottom: 12 },
  etiqueta: { fontSize: 14, fontWeight: "700", marginBottom: 8 },
  area: { minHeight: 140, borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 15, textAlignVertical: "top" },
  ayuda: { fontSize: 12, marginTop: 6 },
  fotos: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  foto: { width: 84, height: 84, borderRadius: 10, borderWidth: 1 },
  agregar: { alignItems: "center", justifyContent: "center", gap: 4, borderStyle: "dashed" },
  quitar: { position: "absolute", top: -6, right: -6, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
});
