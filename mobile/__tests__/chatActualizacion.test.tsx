import React from "react";
import { render, fireEvent, act, screen } from "@testing-library/react-native";

// El chat pide los mensajes al backend: se simula la respuesta
const mockGet = jest.fn();
jest.mock("../src/services/api", () => ({ api: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn() } }));
jest.mock("../src/services/logger", () => ({ logger: { error: jest.fn(), warn: jest.fn() } }));
jest.mock("../src/services/subirFotos", () => ({ subirFotos: jest.fn() }));
jest.mock("../src/components/IncidentPhoto", () => () => null);
jest.mock("../src/components/FotosSelector", () => () => null);
jest.mock("lucide-react-native", () => new Proxy({}, { get: () => () => null }));
// La pantalla "está abierta": useFocusEffect se comporta como useEffect
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return { useFocusEffect: (fn: () => () => void) => useEffect(fn, [fn]) };
});
jest.mock("../src/services/notifications", () => ({ alLlegarNotificacion: () => () => {} }));

import ChatTicket from "../src/components/ChatTicket";

const mensaje = (id: string, texto: string, extra = {}) => ({
  id, tipo: "mensaje", autor: "Técnico", lado: "equipo", requiere_respuesta: false,
  texto, imagenes: [], fecha: "2026-12-10T10:00:00Z", editado: false, ...extra,
});

describe("chat del punto: se actualiza solo sin borrar lo que escribe", () => {
  beforeEach(() => {
    jest.useFakeTimers({ legacyFakeTimers: true });
    mockGet.mockReset();
  });
  afterEach(() => jest.useRealTimers());

  it("a los 15 s trae el mensaje nuevo y lo que el punto escribía sigue ahí", async () => {
    mockGet.mockResolvedValueOnce({
      mensajes: [mensaje("1", "¿Qué modelo es?", { requiere_respuesta: true })],
      puede_escribir: true, motivo: null, mensajes_restantes: 3,
    });
    render(<ChatTicket ticketId="t-1" />);
    await act(async () => {});
    expect(screen.getByText("¿Qué modelo es?")).toBeTruthy();

    fireEvent.changeText(screen.getByPlaceholderText("Escribe tu respuesta..."), "Es una Epson L3");

    mockGet.mockResolvedValueOnce({
      mensajes: [mensaje("1", "¿Qué modelo es?", { requiere_respuesta: true }), mensaje("2", "Y también la serie, por favor")],
      puede_escribir: true, motivo: null, mensajes_restantes: 3,
    });
    await act(async () => {
      jest.advanceTimersByTime(15000);
    });

    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Y también la serie, por favor")).toBeTruthy();
    expect(screen.getByPlaceholderText("Escribe tu respuesta...").props.value).toBe("Es una Epson L3");
  });
});
