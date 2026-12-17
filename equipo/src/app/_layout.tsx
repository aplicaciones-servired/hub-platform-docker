import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, useColorScheme, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ProveedorSesion, useSesion } from "../controladores/SesionControlador";
import { useTema } from "../vistas/tema/Tema";

function Navegacion() {
  const { usuario, cargando } = useSesion();
  const t = useTema();
  if (cargando) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: t.fondo }}>
        <ActivityIndicator color={t.marca} size="large" />
      </View>
    );
  }
  // Sin sesión solo se ve el login; con sesión, el resto de la app
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.fondo } }}>
      <Stack.Protected guard={!usuario}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected guard={!!usuario}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RaizLayout() {
  const oscuro = useColorScheme() === "dark";
  return (
    <SafeAreaProvider>
      <ProveedorSesion>
        <StatusBar style={oscuro ? "light" : "dark"} />
        <Navegacion />
      </ProveedorSesion>
    </SafeAreaProvider>
  );
}
