import { useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSesion, useUsuario } from "../../controladores/SesionControlador";
import { SesionServicio } from "../../servicios/SesionServicio";
import { Boton } from "../../vistas/componentes/Boton";
import { Campo } from "../../vistas/componentes/Campo";
import { Mensajito } from "../../vistas/componentes/Mensajito";
import { useTema } from "../../vistas/tema/Tema";
import { API_URL } from "../../config";
import Constants from "expo-constants";

export default function PantallaPerfil() {
  const t = useTema();
  const usuario = useUsuario();
  const { cerrar } = useSesion();
  const servicio = useMemo(() => new SesionServicio(), []);
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; tipo: "error" | "exito" } | null>(null);
  const [saliendo, setSaliendo] = useState(false);

  async function cambiar() {
    setAviso(null);
    if (nueva.length < 8) return setAviso({ tipo: "error", texto: "La contraseña nueva debe tener mínimo 8 caracteres." });
    if (nueva !== confirmar) return setAviso({ tipo: "error", texto: "La contraseña nueva y la confirmación no coinciden." });
    if (nueva === actual) return setAviso({ tipo: "error", texto: "La contraseña nueva debe ser diferente a la actual." });
    setGuardando(true);
    try {
      await servicio.cambiarContrasena(actual, nueva);
      setActual("");
      setNueva("");
      setConfirmar("");
      setAviso({ tipo: "exito", texto: "Tu contraseña se cambió. Las demás sesiones se cerraron; esta sigue abierta." });
    } catch (err) {
      setAviso({ tipo: "error", texto: (err as Error).message });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        <View style={[estilos.tarjeta, { backgroundColor: t.superficie, borderColor: t.borde }]}>
          <View style={[estilos.avatar, { backgroundColor: t.marca }]}>
            <Text style={{ color: t.textoSobreMarca, fontSize: 22, fontWeight: "700" }}>{usuario.iniciales}</Text>
          </View>
          <Text style={[estilos.nombre, { color: t.texto }]}>{usuario.nombre}</Text>
          <Text style={{ color: t.textoSuave }}>Técnico · {usuario.documento}</Text>
        </View>

        <View style={[estilos.tarjeta, { backgroundColor: t.superficie, borderColor: t.borde, alignItems: "stretch" }]}>
          <Text style={[estilos.titulo, { color: t.texto }]}>Cambiar mi contraseña</Text>
          {aviso && <Mensajito texto={aviso.texto} tipo={aviso.tipo} />}
          <Campo etiqueta="Contraseña actual" value={actual} onChangeText={setActual} secureTextEntry autoComplete="current-password" />
          <Campo etiqueta="Contraseña nueva" value={nueva} onChangeText={setNueva} secureTextEntry autoComplete="new-password" placeholder="Mínimo 8 caracteres" />
          <Campo etiqueta="Confirmar contraseña nueva" value={confirmar} onChangeText={setConfirmar} secureTextEntry autoComplete="new-password" />
          <Boton texto="Cambiar contraseña" alPresionar={cambiar} cargando={guardando} />
          <Text style={[estilos.ayuda, { color: t.textoSuave }]}>
            Si no recuerdas la actual, pídele a un administrador que te la restablezca.
          </Text>
        </View>

        <Boton
          texto="Cerrar sesión"
          variante="peligro"
          cargando={saliendo}
          alPresionar={async () => {
            setSaliendo(true);
            await cerrar();
          }}
        />
        <Text style={[estilos.version, { color: t.textoSuave }]}>
          Versión {Constants.expoConfig?.version ?? "1.0.0"} · {API_URL.replace(/^https?:\/\//, "")}
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const estilos = StyleSheet.create({
  contenido: { padding: 16, paddingBottom: 40, gap: 14 },
  tarjeta: { borderWidth: 1, borderRadius: 14, padding: 16, alignItems: "center", gap: 4 },
  avatar: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  nombre: { fontSize: 18, fontWeight: "700" },
  titulo: { fontSize: 16, fontWeight: "700", marginBottom: 12 },
  ayuda: { fontSize: 12, marginTop: 10, textAlign: "center" },
  version: { fontSize: 11, textAlign: "center" },
});
