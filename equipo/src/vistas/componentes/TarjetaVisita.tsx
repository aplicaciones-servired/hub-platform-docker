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
 * La ruta del ticket, con un solo botón grande según el paso. Sale en todos los tickets del técnico sin resolver:
 * Iniciar ruta → Llegué al punto → Terminé (abre Resolver; al resolver, la ruta se cierra sola).
 * Si lo resuelve sin ir al punto, simplemente no toca "Iniciar ruta".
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

  if (v.cargando) return null;
  // Sin ruta abierta: el botón "Iniciar ruta" sale si el ticket es mío, no está resuelto ni en Desarrollo
  const sinRuta = !visita || !visita.estaAbierta;
  const esMio = ticket.tecnicoId === usuarioId;
  if (sinRuta && (!esMio || ticket.estaResuelto || ticket.enAreaDesarrollo)) return null;
  if (!sinRuta && !visita!.esDe(usuarioId)) return null;
  // ¿Va en la ruta de OTRO ticket? Entonces aquí no puede iniciar
  const vaEnOtraRuta = !!jornada.ticketEnCurso && jornada.ticketEnCurso !== ticket.id;

  // "Llegué al punto" marcado sin señal, esperando para enviarse (hora en que tocó el botón)
  const llegadaSinEnviar = visita ? (jornada.lleguesPendientes[visita.id] ?? null) : null;

  const punto = visita?.ubicacionPunto ?? null;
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

      {(sinRuta || visita!.estado === "enviado") &&
        (vaEnOtraRuta ? (
          <Text style={[estilos.texto, { color: t.textoSuave }]}>
            Ya vas en la ruta de otro ticket. Cuando lo resuelvas, podrás iniciar la ruta de este.
          </Text>
        ) : (
          <>
            <Text style={[estilos.texto, { color: t.texto }]}>
              ¿Vas a ir al punto? Toca “Iniciar ruta” cuando salgas. Desde ahí se comparte tu ubicación con el coordinador.
            </Text>
            <Boton texto="Iniciar ruta" alPresionar={v.iniciar} cargando={v.ocupado} />
          </>
        ))}

      {visita?.estado === "en_ruta" &&
        (llegadaSinEnviar ? (
          <>
            <Text style={[estilos.texto, { color: t.texto }]}>
              Marcaste tu llegada a las {hora(new Date(llegadaSinEnviar))}
            </Text>
            <Text style={[estilos.suave, { color: t.aviso }]}>
              No hay señal: se enviará sola cuando vuelva, con la hora en que llegaste. Deja la app abierta.
            </Text>
          </>
        ) : (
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
        ))}

      {visita?.estado === "en_sitio" && (
        <>
          <Text style={[estilos.texto, { color: t.texto }]}>
            Llegaste{visita.llegada ? ` a las ${hora(visita.llegada)}` : ""}{visita.llegada ? "" : "."} Cuando termines el trabajo, resuelve el ticket.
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
