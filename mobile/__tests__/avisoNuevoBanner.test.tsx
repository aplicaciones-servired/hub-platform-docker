import React from "react";
import { render, act, screen, fireEvent } from "@testing-library/react-native";
import { Text, TouchableOpacity } from "react-native";

// Servidor simulado: la lista de avisos del punto
let mockAvisos: Array<Record<string, unknown>> = [];
jest.mock("../src/services/api", () => ({ api: { get: jest.fn(async () => ({ items: mockAvisos })) } }));
// Lo que el celular guarda
const mockGuardado: Record<string, string> = {};
jest.mock("../src/services/storage", () => ({
  guardarDato: jest.fn(async (k: string, v: string) => { mockGuardado[k] = v; }),
  leerDato: jest.fn(async (k: string) => mockGuardado[k] ?? null),
}));
jest.mock("../src/services/notifications", () => ({ alLlegarNotificacion: () => () => {} }));
jest.mock("../src/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "punto-1" } }) }));
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("lucide-react-native", () => new Proxy({}, { get: () => () => null }));

import { AvisosProvider, useAvisos } from "../src/contexts/AvisosContext";
import AvisoNuevoBanner from "../src/components/AvisoNuevoBanner";

const aviso = (id: string, ticketId: string, fecha: string, tipo = "informativo") => ({
  id, content: `Tienes un mensaje nuevo en el ticket ${ticketId}`, created_at: fecha, is_bot: true, metadata: { ticketId, tipo },
});

// Botón de prueba que hace lo mismo que entrar al detalle del ticket
function EntrarAlTicket({ id }: { id: string }) {
  const { marcarVisto } = useAvisos();
  return <TouchableOpacity onPress={() => marcarVisto(id)}><Text>entrar {id}</Text></TouchableOpacity>;
}

const pasar15s = async () => {
  await act(async () => { jest.advanceTimersByTime(15000); });
  await act(async () => {});
};

describe("aviso verde de mensaje nuevo en la app del punto", () => {
  beforeEach(() => { jest.useFakeTimers({ legacyFakeTimers: true }); mockAvisos = []; mockPush.mockReset(); for (const k of Object.keys(mockGuardado)) delete mockGuardado[k]; });
  afterEach(() => jest.useRealTimers());

  it("no muestra avisos viejos; muestra el nuevo y se queda hasta entrar al ticket", async () => {
    mockAvisos = [aviso("a1", "T1", "2026-12-10T10:00:00Z")]; // ya existía antes de instalar
    const ui = (
      <AvisosProvider>
        <AvisoNuevoBanner />
        <EntrarAlTicket id="T1" />
      </AvisosProvider>
    );
    const { rerender } = render(ui);
    await act(async () => {});
    await act(async () => {});
    expect(screen.queryByText("Tienes un mensaje nuevo")).toBeNull(); // el viejo no sale

    mockAvisos = [aviso("a2", "T1", "2026-12-10T10:05:00Z", "pide_respuesta"), ...mockAvisos];
    await pasar15s();
    expect(screen.getByText("Te piden una respuesta")).toBeTruthy();

    await pasar15s(); // pasa el tiempo y sigue ahí
    expect(screen.getByText("Te piden una respuesta")).toBeTruthy();

    fireEvent.press(screen.getByText("Te piden una respuesta"));
    expect(mockPush).toHaveBeenCalledWith("/incidente/T1");

    fireEvent.press(screen.getByText("entrar T1"));
    await act(async () => {});
    expect(screen.queryByText("Te piden una respuesta")).toBeNull(); // entró: se quita

    rerender(ui);
    await pasar15s();
    expect(screen.queryByText("Te piden una respuesta")).toBeNull(); // no vuelve a salir
    expect(JSON.parse(mockGuardado["avisos_vistos_punto-1"]).T1).toBeGreaterThan(0); // quedó guardado
  });

  it("con avisos de dos tickets dice cuántos, y en el detalle de uno no muestra los de ese", async () => {
    render(
      <AvisosProvider>
        <AvisoNuevoBanner ticketActual="T2" />
      </AvisosProvider>
    );
    await act(async () => {});
    await act(async () => {});
    mockAvisos = [aviso("b1", "T2", "2026-12-10T11:00:00Z"), aviso("b2", "T3", "2026-12-10T11:01:00Z", "resuelto")];
    await pasar15s();
    // estando en T2 solo cuenta T3
    expect(screen.getByText("Tu ticket fue resuelto")).toBeTruthy();
  });

  it("punto SIN avisos antes: el PRIMER mensaje ya muestra el aviso (era el error)", async () => {
    mockAvisos = []; // punto nuevo, nunca le ha llegado nada
    render(
      <AvisosProvider>
        <AvisoNuevoBanner />
      </AvisosProvider>
    );
    await act(async () => {});
    await act(async () => {});
    mockAvisos = [aviso("c1", "T9", "2026-12-11T09:00:00Z")];
    await pasar15s();
    expect(screen.getByText("Tienes un mensaje nuevo")).toBeTruthy();
  });

  it("servidor con la hora corrida 5 h: entrar al ticket no esconde los mensajes que llegan después", async () => {
    const hace5h = (min: number) => new Date(Date.now() - 5 * 3600000 + min * 60000).toISOString();
    mockAvisos = [aviso("d1", "T5", hace5h(0))];
    render(
      <AvisosProvider>
        <AvisoNuevoBanner />
        <EntrarAlTicket id="T5" />
      </AvisosProvider>
    );
    await act(async () => {});
    await act(async () => {});
    fireEvent.press(screen.getByText("entrar T5")); // el punto entra al ticket
    await act(async () => {});
    mockAvisos = [aviso("d2", "T5", hace5h(1)), ...mockAvisos]; // le escriben (la hora sigue corrida)
    await pasar15s();
    expect(screen.getByText("Tienes un mensaje nuevo")).toBeTruthy();
  });
});
