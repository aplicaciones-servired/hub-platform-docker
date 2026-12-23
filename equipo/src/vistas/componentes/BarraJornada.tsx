import { useEffect, useState } from "react";
import { Alert, Platform, StyleSheet, Text, View } from "react-native";
import { useJornada } from "../../controladores/JornadaControlador";
import { Boton } from "./Boton";
import { Mensajito } from "./Mensajito";
import { useTema } from "../tema/Tema";

/** Hora corta de Colombia: "8:05 a. m." */
function hora(fecha: string | Date): string {
  return new Date(fecha).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" });
}

/** "hace 20 s", "hace 3 min" */
function haceCuanto(fecha: Date, ahora: Date): string {
  const s = Math.max(0, Math.round((ahora.getTime() - fecha.getTime()) / 1000));
  return s < 60 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min`;
}

/** Confirmar antes de terminar (en el navegador no hay Alert con botones) */
function confirmar(titulo: string, texto: string, si: () => void) {
  if (Platform.OS === "web") {
    if (window.confirm(`${titulo}\n\n${texto}`)) si();
    return;
  }
  Alert.alert(titulo, texto, [
    { text: "Cancelar", style: "cancel" },
    { text: "Sí, llegué", onPress: si },
  ]);
}

/**
 * Barra del recorrido arriba de la lista de tickets. Solo aparece cuando el técnico está fuera de la sede
 * (desde su primer "Iniciar ruta"). Tiene el botón "Llegué a la sede", que se habilita al resolver un ticket.
 */
export function BarraJornada() {
  const t = useTema();
  const j = useJornada();
  const [ahora, setAhora] = useState(new Date());

  // Para que "hace 20 s" se mueva solo
  useEffect(() => {
    if (!j.jornada) return;
    const reloj = setInterval(() => setAhora(new Date()), 5000);
    return () => clearInterval(reloj);
  }, [j.jornada]);

  // En la sede no se rastrea: no hay barra
  if (j.cargando || !j.jornada) return null;

  // Verde si el último envío fue hace 2 minutos o menos (igual que en el mapa del coordinador)
  const enLinea = !!j.ultimoEnvio && ahora.getTime() - j.ultimoEnvio.getTime() <= 2 * 60 * 1000;

  return (
    <View style={[estilos.caja, { backgroundColor: t.superficie, borderColor: enLinea ? t.exito : t.aviso, borderWidth: 2 }]}>
      {j.error && <Mensajito texto={j.error} />}
      <View style={estilos.fila}>
        <View style={[estilos.punto, { backgroundColor: enLinea ? t.exito : t.aviso }]} />
        <Text style={[estilos.titulo, { color: t.texto, flex: 1 }]}>En ruta desde las {hora(j.jornada.inicio_at)}</Text>
      </View>
      <Text style={[estilos.texto, { color: t.textoSuave }]}>
        {j.ultimoEnvio ? `Ubicación enviada ${haceCuanto(j.ultimoEnvio, ahora)}.` : "Buscando tu ubicación…"}
        {j.pendientes > 0 && !enLinea ? ` ${j.pendientes} guardadas esperando señal.` : ""}
      </Text>
      <Text style={[estilos.texto, { color: t.textoSuave }]}>Deja la app abierta mientras estés fuera de la sede.</Text>
      {j.puedeRegresar ? (
        <Boton
          texto="Llegué a la sede"
          variante="secundario"
          cargando={j.ocupado}
          alPresionar={() =>
            confirmar("¿Llegaste a la sede?", "Se termina tu recorrido y se deja de enviar tu ubicación.", j.terminar)
          }
        />
      ) : (
        <Text style={[estilos.texto, { color: t.textoSuave, fontStyle: "italic" }]}>
          “Llegué a la sede” se habilita cuando resuelvas el ticket de tu ruta.
        </Text>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  caja: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  fila: { flexDirection: "row", alignItems: "center", gap: 8 },
  punto: { width: 12, height: 12, borderRadius: 6 },
  titulo: { fontSize: 16, fontWeight: "700" },
  texto: { fontSize: 13, lineHeight: 18 },
});
