import { useEffect, useRef } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useJornada } from "../../controladores/JornadaControlador";
import { useVisitaTicket } from "../../controladores/VisitaControlador";
import type { Ticket } from "../../modelos/Ticket";
import { Boton } from "./Boton";
import { Mensajito } from "./Mensajito";
import { useTema } from "../tema/Tema";

function hora(fecha: Date): string {
  return fecha.toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" });
}

interface Props {
  ticket: Ticket;
  usuarioId: string;
  /** Abre el formulario de Resolver (el mismo del botón "Resolver ticket") */
  alResolver: () => void;
  /** Para recargar el ticket después de cada paso (al iniciar la ruta pasa a En proceso) */
  alCambiar: () => void;
}

/**
 * La visita del ticket, con un solo botón grande según el paso:
 * Iniciar ruta → Llegué al punto → Terminé (abre Resolver; al resolver, la visita se termina sola).
 */
export function TarjetaVisita({ ticket, usuarioId, alResolver, alCambiar }: Props) {
  const t = useTema();
  const jornada = useJornada();
  const v = useVisitaTicket(ticket.id, alCambiar);
  const visita = v.visita;

  // Cuando el ticket queda resuelto estando en el punto, la visita se termina sola
  const terminando = useRef(false);
  useEffect(() => {
    if (visita?.estado === "en_sitio" && ticket.estaResuelto && !terminando.current) {
      terminando.current = true;
      v.terminar().finally(() => (terminando.current = false));
    }
  }, [visita?.estado, ticket.estaResuelto]); // eslint-disable-line react-hooks/exhaustive-deps

  if (v.cargando || !visita || !visita.estaAbierta || !visita.esDe(usuarioId)) return null;

  const punto = visita.ubicacionPunto;
  const comoLlegar = () =>
    Linking.openURL(
      punto
        ? `https://www.google.com/maps/dir/?api=1&destination=${punto.lat},${punto.lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ticket.puntoVenta)}`
    );

  return (
    <View style={[estilos.caja, { backgroundColor: t.superficie, borderColor: t.marca }]}>
      <Text style={[estilos.titulo, { color: t.marca }]}>Ruta al punto</Text>
      {v.error && <Mensajito texto={v.error} />}

      {visita.estado === "enviado" && (
        <>
          <Text style={[estilos.texto, { color: t.texto }]}>
            Este ticket se resuelve en el punto. Cuando salgas hacia allá, toca “Iniciar ruta”.
          </Text>
          {jornada.jornada ? (
            <Boton texto="Iniciar ruta" alPresionar={v.iniciar} cargando={v.ocupado} />
          ) : (
            <>
              <Text style={[estilos.texto, { color: t.textoSuave }]}>Para salir, primero inicia tu jornada.</Text>
              <Boton texto="Iniciar jornada" alPresionar={jornada.iniciar} cargando={jornada.ocupado} />
            </>
          )}
        </>
      )}

      {visita.estado === "en_ruta" && (
        <>
          <Text style={[estilos.texto, { color: t.texto }]}>
            Vas en camino{visita.inicio ? ` desde las ${hora(visita.inicio)}` : ""}.
          </Text>
          {visita.salidaDesde && (
            <Text style={[estilos.suave, { color: t.textoSuave }]}>Saliste desde {visita.salidaDesde}.</Text>
          )}
          <Boton texto="Llegué al punto" alPresionar={v.llegue} cargando={v.ocupado} />
          <Boton texto="Cómo llegar (mapa)" variante="secundario" alPresionar={comoLlegar} />
        </>
      )}

      {visita.estado === "en_sitio" && (
        <>
          <Text style={[estilos.texto, { color: t.texto }]}>
            Llegaste{visita.llegada ? ` a las ${hora(visita.llegada)}` : ""}. Cuando termines el trabajo, resuelve el ticket.
          </Text>
          <Boton texto="Terminé: resolver ticket" alPresionar={alResolver} cargando={v.ocupado} />
        </>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  caja: { borderWidth: 2, borderRadius: 14, padding: 14, gap: 10 },
  titulo: { fontSize: 14, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.4 },
  texto: { fontSize: 15, lineHeight: 21 },
  suave: { fontSize: 13, lineHeight: 18 },
});
