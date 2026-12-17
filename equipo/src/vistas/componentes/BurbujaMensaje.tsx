import { StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { Mensaje } from "../../modelos/Mensaje";
import { FotoTicket } from "./FotoTicket";
import { fechaCorta } from "../formato";
import { useTema } from "../tema/Tema";

/** Un mensaje del Seguimiento con los mismos colores del dashboard (y su versión oscura) */
export function BurbujaMensaje({ mensaje }: { mensaje: Mensaje }) {
  const t = useTema();

  if (mensaje.esAviso) {
    return (
      <View style={estilos.aviso}>
        <Text style={[estilos.avisoTexto, { color: t.textoSuave, backgroundColor: t.superficieSuave }]}>
          {mensaje.texto} · {fechaCorta(mensaje.fecha)}
        </Text>
      </View>
    );
  }

  const derecha = mensaje.aLaDerecha;
  const estiloBurbuja = mensaje.esNotaInterna
    ? { backgroundColor: t.burbujaNota, borderColor: t.burbujaNotaBorde, borderWidth: 1 }
    : mensaje.esSolucion
      ? { backgroundColor: t.superficie, borderColor: t.exito, borderWidth: 2 }
      : derecha
        ? { backgroundColor: t.marca, borderColor: t.marca, borderWidth: 1 }
        : { backgroundColor: t.burbujaPunto, borderColor: t.burbujaPuntoBorde, borderWidth: 1 };
  const colorTexto = derecha && !mensaje.esNotaInterna && !mensaje.esSolucion ? t.textoSobreMarca : t.texto;

  return (
    <View style={[estilos.fila, { alignItems: derecha ? "flex-end" : "flex-start" }]}>
      <View style={estilos.encabezado}>
        {mensaje.esNotaInterna && <Ionicons name="lock-closed-outline" size={12} color={t.textoSuave} />}
        <Text style={[estilos.autor, { color: t.texto }]}>{mensaje.autor}</Text>
        {mensaje.esSolicitud && <Text style={[estilos.marca, { color: t.textoSuave }]}>· Solicitud</Text>}
        {mensaje.esNotaInterna && <Text style={[estilos.marca, { color: t.textoSuave }]}>· Nota interna</Text>}
        {mensaje.pideRespuesta && <Text style={[estilos.marca, { color: t.aviso }]}>· Pide respuesta</Text>}
        {mensaje.esSolucion && <Text style={[estilos.marca, { color: t.exito }]}>· Solución</Text>}
      </View>
      <View style={[estilos.burbuja, estiloBurbuja]}>
        {!!mensaje.texto && <Text style={[estilos.texto, { color: colorTexto }]}>{mensaje.texto}</Text>}
        {mensaje.fotos.length > 0 && (
          <View style={estilos.fotos}>
            {mensaje.fotos.map((f) => (
              <FotoTicket key={f} llave={f} estilo={estilos.foto} />
            ))}
          </View>
        )}
      </View>
      <Text style={[estilos.hora, { color: t.textoSuave }]}>
        {fechaCorta(mensaje.fecha)}
        {mensaje.fueEditado ? " · editado" : ""}
      </Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: { marginBottom: 14 },
  encabezado: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 4, flexWrap: "wrap" },
  autor: { fontSize: 12, fontWeight: "700" },
  marca: { fontSize: 12, fontWeight: "600" },
  burbuja: { maxWidth: "88%", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  texto: { fontSize: 15, lineHeight: 21 },
  fotos: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  foto: { width: 80, height: 80 },
  hora: { fontSize: 11, marginTop: 4 },
  aviso: { alignItems: "center", marginBottom: 14 },
  avisoTexto: { fontSize: 12, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, textAlign: "center", overflow: "hidden" },
});
