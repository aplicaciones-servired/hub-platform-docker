import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useUsuario } from "../../../controladores/SesionControlador";
import { useDetalleTicket } from "../../../controladores/DetalleTicketControlador";
import { Seguimiento } from "../../../vistas/componentes/Seguimiento";
import { FormularioResolver } from "../../../vistas/componentes/FormularioResolver";
import { EtiquetaEstado } from "../../../vistas/componentes/EtiquetaEstado";
import { FotoTicket } from "../../../vistas/componentes/FotoTicket";
import { Boton } from "../../../vistas/componentes/Boton";
import { Mensajito } from "../../../vistas/componentes/Mensajito";
import { TarjetaVisita } from "../../../vistas/componentes/TarjetaVisita";
import { fechaCorta } from "../../../vistas/formato";
import { useTema } from "../../../vistas/tema/Tema";
import { ETIQUETA_ESTADO, type Ticket } from "../../../modelos/Ticket";

type Vista = "detalle" | "seguimiento";

export default function PantallaTicket() {
  const t = useTema();
  const { id } = useLocalSearchParams<{ id: string }>();
  const usuario = useUsuario();
  const detalle = useDetalleTicket(id, usuario.id);
  const [vista, setVista] = useState<Vista>("detalle");
  const ticket = detalle.ticket;


  return (
    <SafeAreaView edges={["bottom"]} style={{ flex: 1 }}>
      <Stack.Screen options={{ title: ticket?.codigo ?? "Ticket" }} />
      <View style={[estilos.selector, { backgroundColor: t.superficie, borderColor: t.borde }]}>
        <View style={[estilos.pestanas, { backgroundColor: t.superficieSuave }]}>
          {(["detalle", "seguimiento"] as Vista[]).map((v) => {
            const activa = vista === v;
            return (
              <Pressable
                key={v}
                accessibilityRole="tab"
                accessibilityState={{ selected: activa }}
                onPress={() => setVista(v)}
                style={[estilos.pestana, activa && { backgroundColor: t.superficie, borderColor: t.borde }]}
              >
                <Text style={{ color: activa ? t.texto : t.textoSuave, fontWeight: activa ? "700" : "500" }}>
                  {v === "detalle" ? "Detalle" : "Seguimiento"}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {detalle.cargando && !ticket ? (
        <View style={estilos.centro}>
          <ActivityIndicator color={t.marca} size="large" />
        </View>
      ) : !ticket ? (
        <View style={{ padding: 16 }}>
          <Mensajito texto={detalle.error ?? "No se encontró el ticket."} />
        </View>
      ) : vista === "seguimiento" ? (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 0}
        >
          <Seguimiento ticketId={ticket.id} />
        </KeyboardAvoidingView>
      ) : (
        <Detalle ticket={ticket} usuarioId={usuario.id} detalle={detalle} />
      )}
    </SafeAreaView>
  );
}

function Detalle({ ticket, usuarioId, detalle }: { ticket: Ticket; usuarioId: string; detalle: ReturnType<typeof useDetalleTicket> }) {
  const t = useTema();
  const esMio = ticket.esDe(usuarioId);
  const [resolviendo, setResolviendo] = useState(false);

  return (
    <ScrollView contentContainerStyle={estilos.contenido}>
      <FormularioResolver visible={resolviendo} alCerrar={() => setResolviendo(false)} detalle={detalle} />
      {detalle.error && !resolviendo && <Mensajito texto={detalle.error} />}

      <TarjetaVisita
        ticket={ticket}
        usuarioId={usuarioId}
        alResolver={() => setResolviendo(true)}
        alCambiar={detalle.recargar}
      />
      
      <View style={[estilos.tarjeta, { backgroundColor: t.superficie, borderColor: t.borde }]}>
        <View style={estilos.fila}>
          <Text style={[estilos.codigo, { color: t.marca }]}>{ticket.codigo}</Text>
          <EtiquetaEstado estado={ticket.estado} />
        </View>
        <Text style={[estilos.descripcion, { color: t.texto }]}>{ticket.descripcion}</Text>
        <Text style={[estilos.suave, { color: t.textoSuave }]}>{ticket.tipo}</Text>
        {ticket.fotos.length > 0 && (
          <View style={estilos.fotos}>
            {ticket.fotos.map((f) => (
              <FotoTicket key={f} llave={f} />
            ))}
          </View>
        )}
      </View>

      <View style={[estilos.tarjeta, { backgroundColor: t.superficie, borderColor: t.borde }]}>
        <Dato etiqueta="Punto de venta" valor={ticket.puntoVenta} />
        <Dato etiqueta="Código del punto" valor={ticket.codigoPunto} />
        <Dato etiqueta="Solicitante" valor={ticket.solicitante} />
        {ticket.cedulaSolicitante && <Dato etiqueta="Cédula del solicitante" valor={ticket.cedulaSolicitante} />}
        {ticket.telefono && (
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(`tel:${ticket.telefono}`)}>
            <Dato etiqueta="Teléfono (toca para llamar)" valor={ticket.telefono} enlace />
          </Pressable>
        )}
        <Dato etiqueta="Técnico asignado" valor={ticket.asignadoA(usuarioId)} />
        <Dato etiqueta="Creado" valor={fechaCorta(ticket.creado)} />
        {ticket.enAreaDesarrollo && <Dato etiqueta="Ubicación" valor="En el Área de Desarrollo" />}
      </View>

      {ticket.estaResuelto && ticket.solucion && (
        <View style={[estilos.tarjeta, { backgroundColor: t.superficie, borderColor: t.exito, borderWidth: 2 }]}>
          <Text style={[estilos.titulo, { color: t.exito }]}>Solución</Text>
          <Text style={{ color: t.texto, fontSize: 15, lineHeight: 21 }}>{ticket.solucion}</Text>
          {ticket.fotosSolucion.length > 0 && (
            <View style={estilos.fotos}>
              {ticket.fotosSolucion.map((f) => (
                <FotoTicket key={f} llave={f} />
              ))}
            </View>
          )}
        </View>
      )}

      {/* Acciones: las mismas reglas que exige la API */}
      <View style={estilos.acciones}>
        {ticket.puedeTomar() && (
          <Boton
            texto="Tomar ticket"
            alPresionar={detalle.tomar}
            cargando={detalle.ocupado}
          />
        )}
        {ticket.puedeGestionar(usuarioId) && (
          <>
            {ticket.estadosSiguientes().map((e) => (
              <Boton
                key={e}
                texto={`Pasar a ${ETIQUETA_ESTADO[e].toLowerCase()}`}
                variante="secundario"
                alPresionar={() => detalle.cambiarEstado(e as "pendiente" | "en_proceso")}
                deshabilitado={detalle.ocupado}
              />
            ))}
            <Boton
              texto="Resolver ticket"
              alPresionar={() => setResolviendo(true)}
              deshabilitado={detalle.ocupado}
            />
          </>
        )}
        {!esMio && !ticket.estaResuelto && !ticket.puedeTomar() && (
          <Text style={[estilos.suave, { color: t.textoSuave, textAlign: "center" }]}>
            {ticket.enAreaDesarrollo
              ? "Este ticket está en el Área de Desarrollo."
              : `Este ticket lo tiene ${ticket.asignadoA(usuarioId).toLowerCase() === "otro técnico" ? "otro técnico" : ticket.asignadoA(usuarioId)}.`}
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

function Dato({ etiqueta, valor, enlace }: { etiqueta: string; valor: string; enlace?: boolean }) {
  const t = useTema();
  return (
    <View style={estilos.dato}>
      <Text style={[estilos.etiqueta, { color: t.textoSuave }]}>{etiqueta}</Text>
      <Text style={[estilos.valor, { color: enlace ? t.marca : t.texto }]}>{valor}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  selector: { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1 },
  pestanas: { flexDirection: "row", borderRadius: 12, padding: 4 },
  pestana: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 9, borderWidth: 1, borderColor: "transparent" },
  centro: { flex: 1, alignItems: "center", justifyContent: "center" },
  contenido: { padding: 14, paddingBottom: 40, gap: 12 },
  tarjeta: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  fila: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  codigo: { fontSize: 14, fontWeight: "700" },
  descripcion: { fontSize: 16, lineHeight: 22 },
  suave: { fontSize: 13 },
  titulo: { fontSize: 14, fontWeight: "700" },
  fotos: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  dato: { paddingVertical: 4 },
  etiqueta: { fontSize: 11, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.4 },
  valor: { fontSize: 15, marginTop: 2 },
  acciones: { gap: 10, marginTop: 4 },
});
