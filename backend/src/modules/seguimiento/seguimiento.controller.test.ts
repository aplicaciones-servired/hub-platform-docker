import { describe, it, expect, vi } from "vitest";
import { esTecnico, puntosValidos } from "./seguimiento.controller";
import { ubicacionesSchema, MAX_PUNTOS_POR_ENVIO } from "./seguimiento.schema";

vi.mock("../../db", () => ({ db: {} }));

const ahora = new Date("2026-12-21T15:00:00.000Z");
const punto = (tomada_at: string) => ({ lat: 4.6097, lng: -74.0817, tomada_at });

describe("seguimiento: quién lleva jornada", () => {
  it("solo el técnico", () => {
    expect(esTecnico("tecnico")).toBe(true);
    expect(esTecnico("admin")).toBe(false);
    expect(esTecnico("desarrollador")).toBe(false);
    expect(esTecnico("user")).toBe(false);
    expect(esTecnico(undefined)).toBe(false);
  });
});

describe("seguimiento: ubicaciones con hora imposible se descartan", () => {
  it("guarda las de las últimas 24 horas", () => {
    const r = puntosValidos([punto("2026-12-21T14:59:30.000Z"), punto("2026-12-20T16:00:00.000Z")], ahora);
    expect(r).toHaveLength(2);
  });

  it("descarta las de hace más de 24 horas y las de más de 5 minutos en el futuro", () => {
    const r = puntosValidos(
      [punto("2026-12-20T14:00:00.000Z"), punto("2026-12-21T15:10:00.000Z"), punto("2026-12-21T15:04:00.000Z")],
      ahora
    );
    expect(r.map((p) => p.tomada_at)).toEqual(["2026-12-21T15:04:00.000Z"]);
  });
});

describe("seguimiento: datos que envía el celular", () => {
  it("acepta un paquete normal", () => {
    expect(ubicacionesSchema.safeParse({ puntos: [punto("2026-12-21T15:00:00.000Z")] }).success).toBe(true);
  });

  it("rechaza coordenadas imposibles, paquetes vacíos o demasiado grandes", () => {
    expect(ubicacionesSchema.safeParse({ puntos: [{ ...punto("2026-12-21T15:00:00Z"), lat: 120 }] }).success).toBe(false);
    expect(ubicacionesSchema.safeParse({ puntos: [] }).success).toBe(false);
    const muchos = Array.from({ length: MAX_PUNTOS_POR_ENVIO + 1 }, () => punto("2026-12-21T15:00:00Z"));
    expect(ubicacionesSchema.safeParse({ puntos: muchos }).success).toBe(false);
  });

  it("rechaza una hora que no es fecha", () => {
    expect(ubicacionesSchema.safeParse({ puntos: [punto("ayer")] }).success).toBe(false);
  });
});
