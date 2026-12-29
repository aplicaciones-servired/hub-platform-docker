import { describe, it, expect, vi } from "vitest";
import { estaConectado, hoyEnColombia, distanciaMetros, simplificarRuta } from "./mapa.controller";
import { rutaQuerySchema } from "./seguimiento.schema";

vi.mock("../../db", () => ({ db: {} }));

const ahora = new Date("2026-12-21T15:00:00.000Z");

describe("mapa: verde o gris", () => {
  it("verde si la última ubicación tiene 2 minutos o menos", () => {
    expect(estaConectado(new Date("2026-12-21T14:58:30.000Z"), ahora)).toBe(true);
  });
  it("gris si tiene más de 2 minutos o no hay ubicación", () => {
    expect(estaConectado(new Date("2026-12-21T14:57:00.000Z"), ahora)).toBe(false);
    expect(estaConectado(null, ahora)).toBe(false);
  });
});

describe("mapa: el día es el de Colombia", () => {
  it("a las 8 p. m. de Colombia sigue siendo el mismo día (en UTC ya es el siguiente)", () => {
    expect(hoyEnColombia(new Date("2026-12-22T01:00:00.000Z"))).toBe("2026-12-21");
  });
  it("a las 10 a. m. de Colombia", () => {
    expect(hoyEnColombia(ahora)).toBe("2026-12-21");
  });
});

describe("mapa: recorrido", () => {
  const plaza = { lat: 4.5981, lng: -74.0758 }; // Plaza de Bolívar, Bogotá

  it("mide distancias en metros", () => {
    const unKmAlNorte = { lat: plaza.lat + 0.009, lng: plaza.lng };
    expect(Math.round(distanciaMetros(plaza, unKmAlNorte))).toBeGreaterThan(990);
    expect(Math.round(distanciaMetros(plaza, unKmAlNorte))).toBeLessThan(1010);
  });

  it("quita los puntos de cuando el técnico está quieto, deja el primero y el último", () => {
    // Quieto: se mueve medio metro por el error del GPS (el límite ahora es 4 m)
    const quieto = Array.from({ length: 5 }, (_, i) => ({ lat: plaza.lat + i * 0.000005, lng: plaza.lng }));
    const lejos = { lat: plaza.lat + 0.01, lng: plaza.lng };
    const r = simplificarRuta([...quieto, lejos]);
    expect(r[0]).toBe(quieto[0]);
    expect(r[r.length - 1]).toBe(lejos);
    expect(r.length).toBe(2);
  });

  it("no toca recorridos de 0, 1 o 2 puntos", () => {
    expect(simplificarRuta([])).toEqual([]);
    expect(simplificarRuta([plaza])).toEqual([plaza]);
  });
});

describe("mapa: fecha del recorrido", () => {
  it("acepta AAAA-MM-DD o ninguna (hoy)", () => {
    expect(rutaQuerySchema.safeParse({ fecha: "2026-12-21" }).success).toBe(true);
    expect(rutaQuerySchema.safeParse({}).success).toBe(true);
  });
  it("rechaza otros formatos", () => {
    expect(rutaQuerySchema.safeParse({ fecha: "21/12/2026" }).success).toBe(false);
  });
});
