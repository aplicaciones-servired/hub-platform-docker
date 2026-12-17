import { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSesion } from "../controladores/SesionControlador";
import { Boton } from "../vistas/componentes/Boton";
import { Campo } from "../vistas/componentes/Campo";
import { Mensajito } from "../vistas/componentes/Mensajito";
import { useTema } from "../vistas/tema/Tema";
import { EMPRESA } from "../config";

const LOGO =
  EMPRESA === "MULTIRED" ? require("../../assets/multired-logo.png") : require("../../assets/servired-logo.png");

export default function PantallaLogin() {
  const t = useTema();
  const { iniciar } = useSesion();
  const [documento, setDocumento] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function entrar() {
    if (!documento.trim() || !contrasena) {
      setError("Escribe tu documento y tu contraseña.");
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      await iniciar(documento, contrasena);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <SafeAreaView style={[estilos.pantalla, { backgroundColor: t.fondo }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
          <View style={[estilos.logoCaja, { backgroundColor: "#FFFFFF" }]}>
            <Image source={LOGO} style={estilos.logo} resizeMode="contain" accessibilityLabel={`Logo ${EMPRESA}`} />
          </View>
          <Text style={[estilos.titulo, { color: t.texto }]}>Soporte · Técnicos</Text>
          <Text style={[estilos.subtitulo, { color: t.textoSuave }]}>
            Inicia sesión con la misma cuenta del dashboard.
          </Text>

          {error && <Mensajito texto={error} />}

          <Campo
            etiqueta="Documento"
            value={documento}
            onChangeText={setDocumento}
            keyboardType="number-pad"
            autoComplete="username"
            placeholder="Tu número de documento"
            returnKeyType="next"
          />
          <Campo
            etiqueta="Contraseña"
            value={contrasena}
            onChangeText={setContrasena}
            secureTextEntry
            autoComplete="current-password"
            placeholder="Tu contraseña"
            returnKeyType="go"
            onSubmitEditing={entrar}
          />
          <Boton texto="Entrar" alPresionar={entrar} cargando={enviando} estilo={{ marginTop: 6 }} />
          <Text style={[estilos.ayuda, { color: t.textoSuave }]}>
            ¿Olvidaste tu contraseña? Pídele a un administrador que te la restablezca.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1 },
  contenido: { flexGrow: 1, justifyContent: "center", padding: 24, maxWidth: 480, width: "100%", alignSelf: "center" },
  logoCaja: { alignSelf: "center", borderRadius: 16, paddingHorizontal: 18, paddingVertical: 10, marginBottom: 22 },
  logo: { width: 180, height: 60 },
  titulo: { fontSize: 24, fontWeight: "700", textAlign: "center" },
  subtitulo: { fontSize: 14, textAlign: "center", marginTop: 6, marginBottom: 24 },
  ayuda: { fontSize: 13, textAlign: "center", marginTop: 18 },
});
