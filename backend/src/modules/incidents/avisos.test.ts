import { describe, it, expect, vi, beforeEach } from "vitest";

const valuesMock = vi.fn().mockResolvedValue([]);
const tokensMock = vi.fn().mockResolvedValue([{ token: "ExponentPushToken[abc]" }]);
vi.mock("../../db", () => ({
  db: {
    insert: vi.fn(() => ({ values: valuesMock })),
    select: vi.fn(() => ({ from: vi.fn(() => ({ where: tokensMock })) })),
  },
}));
const pushMock = vi.fn().mockResolvedValue(undefined);
vi.mock("./incidents.controller", () => ({ sendExpoPush: (...a: unknown[]) => pushMock(...a) }));

import { avisarMensajeDelEquipo, codigoCorto } from "./avisos";

describe("avisos al punto", () => {
  beforeEach(() => vi.clearAllMocks());

  it("el código corto son los últimos 8 caracteres en mayúscula", () => {
    expect(codigoCorto("5f0c1a2b-0000-4000-8000-00001a2b3c4d")).toBe("1A2B3C4D");
  });

  it("si le piden respuesta: aviso 'pide_respuesta' y notificación al celular", async () => {
    await avisarMensajeDelEquipo("u-1", "5f0c1a2b-0000-4000-8000-00001a2b3c4d", "¿Qué modelo es?", true);
    expect(valuesMock).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: "u-1", is_bot: true, metadata: expect.objectContaining({ tipo: "pide_respuesta" }) })
    );
    expect(pushMock).toHaveBeenCalledTimes(1);
  });

  it("si es informativo: aviso en Inicio, sin notificación al celular", async () => {
    await avisarMensajeDelEquipo("u-1", "5f0c1a2b-0000-4000-8000-00001a2b3c4d", "Vamos en camino", false);
    expect(valuesMock).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ tipo: "informativo" }) }));
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("si falla la base de datos, no lanza error (el mensaje ya quedó guardado)", async () => {
    valuesMock.mockRejectedValueOnce(new Error("caída"));
    await expect(avisarMensajeDelEquipo("u-1", "5f0c1a2b-0000-4000-8000-00001a2b3c4d", "hola", true)).resolves.toBeUndefined();
  });
});
