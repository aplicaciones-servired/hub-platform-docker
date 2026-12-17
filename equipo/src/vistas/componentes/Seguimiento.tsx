import { useRef } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useChat } from "../../controladores/ChatControlador";
import { BurbujaMensaje } from "./BurbujaMensaje";
import { Mensajito } from "./Mensajito";
import { useTema } from "../tema/Tema";
import { MAX_FOTOS } from "../../config";

/** Chat de Seguimiento del ticket (mismas reglas que el dashboard web) */
export function Seguimiento({ ticketId }: { ticketId: string }) {
  const t = useTema();
  const chat = useChat(ticketId);
  const desplazador = useRef<ScrollViewInstance>(null);
  const c = chat.conversacion;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={desplazador}
        contentContainerStyle={estilos.mensajes}
        onContentSizeChange={() => desplazador.current?.scrollToEnd({ animated: false })}
        keyboardShouldPersistTaps="handled"
      >
        {chat.errorCarga && <Mensajito texto={chat.errorCarga} />}
        {!c && !chat.errorCarga && <ActivityIndicator color={t.marca} style={{ marginTop: 30 }} />}
        {c && c.mensajes.length === 0 && (
          <Text style={[estilos.vacio, { color: t.textoSuave }]}>Todavía no hay mensajes.</Text>
        )}
        {c?.mensajes.map((m) => <BurbujaMensaje key={m.id} mensaje={m} />)}
      </ScrollView>

      {c && !c.puedeEscribir ? (
        <View style={[estilos.bloqueado, { borderColor: t.borde, backgroundColor: t.superficie }]}>
          <Ionicons name="lock-closed-outline" size={16} color={t.textoSuave} />
          <Text style={{ color: t.textoSuave, flex: 1 }}>{c.motivo ?? "No puedes escribir en este chat."}</Text>
        </View>
      ) : (
        <View style={[estilos.redactor, { borderColor: t.borde, backgroundColor: t.superficie }]}>
          {chat.errorEnvio && <Mensajito texto={chat.errorEnvio} />}

          <View style={estilos.opciones}>
            <Opcion
              icono="lock-closed-outline"
              texto="Nota interna"
              activa={chat.notaInterna}
              alPresionar={chat.alternarNota}
            />
            {!chat.notaInterna && (
              <Opcion
                icono="help-circle-outline"
                texto="Pedir respuesta"
                activa={chat.pedirRespuesta}
                alPresionar={chat.alternarPedirRespuesta}
              />
            )}
          </View>

          {chat.fotos.length > 0 && (
            <View style={estilos.previas}>
              {chat.fotos.map((f) => (
                <View key={f.uri}>
                  <Image source={{ uri: f.uri }} style={[estilos.previa, { borderColor: t.borde }]} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Quitar foto"
                    onPress={() => chat.quitarFoto(f.uri)}
                    style={[estilos.quitar, { backgroundColor: t.peligro }]}
                  >
                    <Ionicons name="close" size={14} color="#FFFFFF" />
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          <View style={estilos.filaEnvio}>
            <BotonIcono
              icono="camera-outline"
              etiqueta="Tomar foto"
              deshabilitado={chat.fotos.length >= MAX_FOTOS || chat.enviando}
              alPresionar={() => chat.agregarFotos(true)}
            />
            <BotonIcono
              icono="image-outline"
              etiqueta="Adjuntar fotos"
              deshabilitado={chat.fotos.length >= MAX_FOTOS || chat.enviando}
              alPresionar={() => chat.agregarFotos(false)}
            />
            <TextInput
              value={chat.texto}
              onChangeText={chat.setTexto}
              placeholder={chat.notaInterna ? "Nota solo para el equipo…" : "Escribe un mensaje…"}
              placeholderTextColor={t.textoSuave}
              multiline
              style={[
                estilos.entrada,
                {
                  color: t.texto,
                  borderColor: chat.notaInterna ? t.burbujaNotaBorde : t.borde,
                  backgroundColor: chat.notaInterna ? t.burbujaNota : t.fondo,
                },
              ]}
              accessibilityLabel="Mensaje"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Enviar"
              onPress={chat.enviar}
              disabled={!chat.puedeEnviar}
              style={[estilos.enviar, { backgroundColor: t.marca, opacity: chat.puedeEnviar ? 1 : 0.5 }]}
            >
              {chat.enviando ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="send" size={18} color="#FFFFFF" />}
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

function Opcion({ icono, texto, activa, alPresionar }: { icono: keyof typeof Ionicons.glyphMap; texto: string; activa: boolean; alPresionar: () => void }) {
  const t = useTema();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: activa }}
      onPress={alPresionar}
      style={[estilos.opcion, { borderColor: activa ? t.aviso : t.borde, backgroundColor: activa ? t.superficieSuave : "transparent" }]}
    >
      <Ionicons name={icono} size={14} color={activa ? t.aviso : t.textoSuave} />
      <Text style={{ color: activa ? t.aviso : t.textoSuave, fontSize: 13, fontWeight: activa ? "700" : "500" }}>{texto}</Text>
    </Pressable>
  );
}

function BotonIcono({ icono, etiqueta, deshabilitado, alPresionar }: { icono: keyof typeof Ionicons.glyphMap; etiqueta: string; deshabilitado: boolean; alPresionar: () => void }) {
  const t = useTema();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      onPress={alPresionar}
      disabled={deshabilitado}
      style={[estilos.icono, { borderColor: t.borde, opacity: deshabilitado ? 0.4 : 1 }]}
    >
      <Ionicons name={icono} size={20} color={t.textoSuave} />
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  mensajes: { padding: 14, paddingBottom: 20 },
  vacio: { textAlign: "center", marginTop: 30 },
  bloqueado: { flexDirection: "row", gap: 8, alignItems: "center", padding: 14, borderTopWidth: 1 },
  redactor: { borderTopWidth: 1, padding: 10, gap: 8 },
  opciones: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  opcion: { flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  previas: { flexDirection: "row", gap: 8 },
  previa: { width: 56, height: 56, borderRadius: 8, borderWidth: 1 },
  quitar: { position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  filaEnvio: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  icono: { width: 42, height: 42, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  entrada: { flex: 1, minHeight: 42, maxHeight: 120, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  enviar: { width: 44, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
});
