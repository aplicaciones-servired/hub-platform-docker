import { Stack } from "expo-router";
import { useTema } from "../../vistas/tema/Tema";

export default function AppLayout() {
  const t = useTema();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: t.superficie },
        headerTintColor: t.texto,
        headerTitleStyle: { fontWeight: "700" },
        contentStyle: { backgroundColor: t.fondo },
        headerBackButtonDisplayMode: "minimal",
      }}
    >
      <Stack.Screen name="index" options={{ title: "Mis tickets" }} />
      <Stack.Screen name="ticket/[id]" options={{ title: "Ticket" }} />
      <Stack.Screen name="perfil" options={{ title: "Mi perfil" }} />
    </Stack>
  );
}
