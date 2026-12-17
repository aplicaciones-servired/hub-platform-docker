import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Platform, StyleSheet, Text, View, type ImageStyle } from "react-native";
import { FotosServicio } from "../../servicios/FotosServicio";
import { useTema } from "../tema/Tema";

/**
 * Muestra una foto guardada. La foto se pide a la API con la sesión del técnico.
 * En el celular, Image manda las cabeceras; en el navegador (pruebas) se descarga y se muestra.
 */
export function FotoTicket({ llave, estilo }: { llave: string; estilo?: ImageStyle }) {
  const t = useTema();
  const servicio = useMemo(() => new FotosServicio(), []);
  const fuente = useMemo(() => servicio.fuente(llave), [servicio, llave]);
  const [uriWeb, setUriWeb] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    let activo = true;
    let objeto: string | null = null;
    fetch(fuente.uri, { headers: fuente.headers, credentials: "include" })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => {
        objeto = URL.createObjectURL(b);
        if (activo) setUriWeb(objeto);
      })
      .catch(() => activo && setError(true));
    return () => {
      activo = false;
      if (objeto) URL.revokeObjectURL(objeto);
    };
  }, [fuente]);

  const caja = [estilos.foto, { backgroundColor: t.superficieSuave, borderColor: t.borde }, estilo];
  if (error) {
    return (
      <View style={[caja, estilos.centro]}>
        <Text style={[estilos.error, { color: t.textoSuave }]}>Foto no disponible</Text>
      </View>
    );
  }
  if (Platform.OS === "web") {
    if (!uriWeb) {
      return (
        <View style={[caja, estilos.centro]}>
          <ActivityIndicator color={t.textoSuave} />
        </View>
      );
    }
    return <Image source={{ uri: uriWeb }} style={caja} resizeMode="cover" accessibilityLabel="Foto del ticket" />;
  }
  return (
    <Image
      source={{ uri: fuente.uri, headers: fuente.headers }}
      style={caja}
      resizeMode="cover"
      onError={() => setError(true)}
      accessibilityLabel="Foto del ticket"
    />
  );
}

const estilos = StyleSheet.create({
  foto: { width: 96, height: 96, borderRadius: 10, borderWidth: 1 },
  centro: { alignItems: "center", justifyContent: "center", padding: 6 },
  error: { fontSize: 11, textAlign: "center" },
});
