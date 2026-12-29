import { useCallback, useRef } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Stack, router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useListaTickets } from "../../controladores/ListaTicketsControlador";
import { useUsuario } from "../../controladores/SesionControlador";
import { TarjetaTicket } from "../../vistas/componentes/TarjetaTicket";
import { Mensajito } from "../../vistas/componentes/Mensajito";
import { BarraJornada } from "../../vistas/componentes/BarraJornada";
import { MisVisitas } from "../../vistas/componentes/MisVisitas";
import { useTema } from "../../vistas/tema/Tema";
import { ETIQUETA_ESTADO, type EstadoTicket } from "../../modelos/Ticket";
import type { Bandeja } from "../../servicios/TicketsServicio";

const PESTANAS: { id: Bandeja; texto: string }[] = [
  { id: "mios", texto: "Míos" },
  { id: "sin_asignar", texto: "Sin asignar" },
  { id: "resueltos", texto: "Resueltos" },
];
const FILTROS: EstadoTicket[] = ["abierto", "pendiente", "en_proceso"];

export default function PantallaTickets() {
  const t = useTema();
  const usuario = useUsuario();
  const lista = useListaTickets();
  const recargar = useRef(lista.recargar);
  recargar.current = lista.recargar;

  // Al volver de un ticket (por ejemplo, después de tomarlo o resolverlo) la lista se actualiza
  const primeraVez = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (primeraVez.current) {
        primeraVez.current = false;
        return;
      }
      recargar.current();
    }, [])
  );

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: "Tickets",
          headerRight: () => (
            <View style={estilos.acciones}>
              {/* Nuevo ticket a nombre de un punto (queda asignado al técnico) */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Nuevo ticket"
                onPress={() => router.push("/nuevo")}
                style={[estilos.nuevo, { borderColor: t.marca }]}
              >
                <Ionicons name="add" size={18} color={t.marca} />
                <Text style={{ color: t.marca, fontWeight: "700" }}>Nuevo</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Mi perfil"
                onPress={() => router.push("/perfil")}
                style={[estilos.avatar, { backgroundColor: t.marca }]}
              >
                <Text style={{ color: t.textoSobreMarca, fontWeight: "700" }}>{usuario.iniciales}</Text>
              </Pressable>
            </View>
          ),
        }}
      />

      <View style={[estilos.cabecera, { backgroundColor: t.superficie, borderColor: t.borde }]}>
                <BarraJornada />
        <View style={[estilos.pestanas, { backgroundColor: t.superficieSuave }]}>
          {PESTANAS.map((p) => {
            const activa = lista.bandeja === p.id;
            return (
              <Pressable
                key={p.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: activa }}
                onPress={() => lista.cambiarBandeja(p.id)}
                style={[estilos.pestana, activa && { backgroundColor: t.superficie, borderColor: t.borde }]}
              >
                <Text style={{ color: activa ? t.texto : t.textoSuave, fontWeight: activa ? "700" : "500" }}>{p.texto}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[estilos.buscador, { borderColor: t.borde, backgroundColor: t.fondo }]}>
          <Ionicons name="search" size={18} color={t.textoSuave} />
          <TextInput
            value={lista.buscar}
            onChangeText={lista.setBuscar}
            placeholder="Buscar por punto, asunto o ID…"
            placeholderTextColor={t.textoSuave}
            style={[estilos.entradaBuscar, { color: t.texto }]}
            returnKeyType="search"
            accessibilityLabel="Buscar tickets"
          />
        </View>

        {lista.bandeja !== "resueltos" && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.filtros}>
            {[undefined, ...FILTROS].map((e) => {
              const activo = lista.estado === e;
              return (
                <Pressable
                  key={e ?? "todos"}
                  accessibilityRole="button"
                  accessibilityState={{ selected: activo }}
                  onPress={() => lista.setEstado(e)}
                  style={[
                    estilos.filtro,
                    { borderColor: activo ? t.marca : t.borde, backgroundColor: activo ? t.marca : t.superficie },
                  ]}
                >
                  <Text style={{ color: activo ? t.textoSobreMarca : t.texto, fontSize: 13 }}>
                    {e ? ETIQUETA_ESTADO[e] : "Todos"}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      {lista.cargando ? (
        <View style={estilos.centro}>
          <ActivityIndicator color={t.marca} size="large" />
        </View>
      ) : (
        <FlatList
          data={lista.tickets}
          keyExtractor={(x) => x.id}
          contentContainerStyle={estilos.listaContenido}
          renderItem={({ item }) => (
            <TarjetaTicket ticket={item} usuarioId={usuario.id} alPresionar={() => router.push({ pathname: "/ticket/[id]", params: { id: item.id } })} />
          )}
          refreshControl={<RefreshControl refreshing={lista.recargando} onRefresh={lista.recargar} tintColor={t.marca} />}
          onEndReached={lista.cargarMas}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            <>
              {lista.error && <Mensajito texto={lista.error} />}
              {lista.bandeja === "mios" && <MisVisitas />}
            </>
          }
          ListEmptyComponent={
            lista.error ? undefined : (
              <Text style={[estilos.vacio, { color: t.textoSuave }]}>
                {lista.bandeja === "mios"
                  ? "No tienes tickets asignados."
                  : lista.bandeja === "sin_asignar"
                    ? "No hay tickets sin asignar."
                    : "Aún no has resuelto tickets."}
              </Text>
            )
          }
          ListFooterComponent={lista.hayMas ? <ActivityIndicator color={t.textoSuave} style={{ marginVertical: 16 }} /> : undefined}
        />
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  acciones: { flexDirection: "row", alignItems: "center", gap: 10 },
  nuevo: { flexDirection: "row", alignItems: "center", gap: 2, borderWidth: 1.5, borderRadius: 18, paddingHorizontal: 10, height: 34 },
  cabecera: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8, borderBottomWidth: 1, gap: 10 },
  pestanas: { flexDirection: "row", borderRadius: 12, padding: 4 },
  pestana: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 9, borderWidth: 1, borderColor: "transparent" },
  buscador: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, gap: 8 },
  entradaBuscar: { flex: 1, minHeight: 42, fontSize: 14 },
  filtros: { gap: 8, paddingVertical: 2 },
  filtro: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  centro: { flex: 1, alignItems: "center", justifyContent: "center" },
  listaContenido: { padding: 14, paddingBottom: 40 },
  vacio: { textAlign: "center", marginTop: 40, fontSize: 14 },
});
