import { describe, it, expect, vi } from "vitest";
import { esTecnico, puntosValidos, puedeRegresar, debeCerrarseSolo, sinSaltos } from "./seguimiento.controller";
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

describe("seguimiento: ubicaciones imprecisas se descartan", () => {
  it("guarda las de 50 m de error o menos y las que no traen precisión", () => {
    const r = puntosValidos(
      [
        { ...punto("2026-12-21T14:59:00.000Z"), precision_m: 12 },
        { ...punto("2026-12-21T14:59:10.000Z"), precision_m: 50 },
        { ...punto("2026-12-21T14:59:20.000Z"), precision_m: 51 },
        { ...punto("2026-12-21T14:59:30.000Z"), precision_m: 300 },
        punto("2026-12-21T14:59:40.000Z"),
      ],
      ahora
    );
    expect(r.map((p) => p.tomada_at)).toEqual([
      "2026-12-21T14:59:00.000Z",
      "2026-12-21T14:59:10.000Z",
      "2026-12-21T14:59:40.000Z",
    ]);
  });
});

describe("seguimiento: saltos del GPS se descartan", () => {
  it("quita un punto que implica ir a más de 120 km/h y conserva los demás", () => {
    const r = sinSaltos([
      { lat: 3.26196, lng: -76.53938, tomada_at: "2026-12-21T14:59:00.000Z" },
      { lat: 3.26220, lng: -76.53915, tomada_at: "2026-12-21T14:59:05.000Z" }, // ~37 m en 5 s: caminando rápido
      { lat: 3.27200, lng: -76.53000, tomada_at: "2026-12-21T14:59:10.000Z" }, // ~1,4 km en 5 s: salto
      { lat: 3.26240, lng: -76.53895, tomada_at: "2026-12-21T14:59:15.000Z" },
    ]);
    expect(r.map((p) => p.tomada_at)).toEqual([
      "2026-12-21T14:59:00.000Z",
      "2026-12-21T14:59:05.000Z",
      "2026-12-21T14:59:15.000Z",
    ]);
  });

  it("acepta el rumbo opcional y rechaza grados imposibles", () => {
    const base = { lat: 3.26, lng: -76.53, tomada_at: "2026-12-21T14:59:00.000Z" };
    expect(ubicacionesSchema.safeParse({ puntos: [{ ...base, rumbo: 270 }] }).success).toBe(true);
    expect(ubicacionesSchema.safeParse({ puntos: [base] }).success).toBe(true);
    expect(ubicacionesSchema.safeParse({ puntos: [{ ...base, rumbo: 400 }] }).success).toBe(false);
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

describe("seguimiento: regresar a la sede", () => {
  const sede = { lat: 4.5981, lng: -74.0758 };

  it("'Llegué a la sede' se habilita cuando ya resolvió un ticket y no va en otra ruta", () => {
    expect(puedeRegresar(false, 1)).toBe(true);
    expect(puedeRegresar(true, 1)).toBe(false); // va en una ruta
    expect(puedeRegresar(false, 0)).toBe(false); // todavía no resuelve ninguno
  });

  it("el recorrido se cierra solo al entrar a la sede, si ya podía regresar", () => {
    const enLaSede = { lat: sede.lat + 0.0005, lng: sede.lng }; // ~55 m
    const lejos = { lat: sede.lat + 0.01, lng: sede.lng }; // ~1 km
    expect(debeCerrarseSolo(true, enLaSede, sede)).toBe(true);
    expect(debeCerrarseSolo(true, lejos, sede)).toBe(false);
    expect(debeCerrarseSolo(false, enLaSede, sede)).toBe(false); // aún no resuelve
    expect(debeCerrarseSolo(true, enLaSede, null)).toBe(false); // sin sede marcada
  });
});
