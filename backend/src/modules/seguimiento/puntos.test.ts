import { describe, it, expect, vi } from "vitest";
import { centroDePermanencia, debeReemplazar, PERMANENCIA_MINIMA_MS, RADIO_PERMANENCIA_M } from "./puntos";
import { distanciaMetros } from "./geo";
import { moverPuntoSchema, rumboSchema } from "./seguimiento.schema";

vi.mock("../../db", () => ({ db: {} }));

const punto = { lat: 3.2611, lng: -76.5395 };
const inicio = Date.parse("2026-12-29T15:00:00.000Z");
/** Lecturas cada `cada` segundos durante `minutos`, con un pequeño temblor del GPS (~2 m) */
function quieto(minutos: number, cada = 5, base = punto, desde = inicio) {
  const n = Math.floor((minutos * 60) / cada);
  return Array.from({ length: n + 1 }, (_, i) => ({
    lat: base.lat + (i % 2 ? 0.00002 : -0.00002),
    lng: base.lng + (i % 3 ? 0.00001 : -0.00001),
    precision_m: 12,
    tomada_at: new Date(desde + i * cada * 1000).toISOString(),
  }));
}

describe("puntos: confirmar el punto cuando el técnico se queda en el sitio", () => {
  it("los valores acordados: 3 minutos dentro de 40 m", () => {
    expect(PERMANENCIA_MINIMA_MS).toBe(3 * 60 * 1000);
    expect(RADIO_PERMANENCIA_M).toBe(40);
  });

  it("3 minutos quieto: confirma el sitio", () => {
    const centro = centroDePermanencia(quieto(3));
    expect(centro).not.toBeNull();
    expect(distanciaMetros(centro!, punto)).toBeLessThan(5);
  });

  it("menos de 3 minutos: todavía no", () => {
    expect(centroDePermanencia(quieto(2.5))).toBeNull();
  });

  it("tocó Llegué desde la moto y siguió andando: el camino no cuenta, el centro queda en el local", () => {
    // 6 lecturas en movimiento a 100-300 m del punto, después 4 minutos quieto
    const camino = Array.from({ length: 6 }, (_, i) => ({
      lat: punto.lat + 0.0027 - i * 0.00045,
      lng: punto.lng,
      precision_m: 10,
      tomada_at: new Date(inicio + i * 5000).toISOString(),
    }));
    const centro = centroDePermanencia([...camino, ...quieto(4, 5, punto, inicio + 30_000)]);
    expect(centro).not.toBeNull();
    expect(distanciaMetros(centro!, punto)).toBeLessThan(5);
  });

  it("las lecturas imprecisas (más de 30 m de error) no cuentan", () => {
    const malas = quieto(5).map((p) => ({ ...p, precision_m: 45 }));
    expect(centroDePermanencia(malas)).toBeNull();
  });

  it("anduvo de un lado a otro (más de 40 m) sin quedarse 3 min en ningún sitio: no confirma", () => {
    const a = quieto(1.5);
    const b = quieto(1.5, 5, { lat: punto.lat + 0.0009, lng: punto.lng }, inicio + 95_000); // ~100 m
    expect(centroDePermanencia([...a, ...b])).toBeNull();
  });
});

describe("puntos: ¿quién gana cuando ya hay una ubicación guardada?", () => {
  it("Llegué (provisional) solo si no hay una o la que hay también es provisional", () => {
    expect(debeReemplazar("llegue", null)).toBe(true);
    expect(debeReemplazar("llegue", "llegue")).toBe(true);
    expect(debeReemplazar("llegue", "permanencia")).toBe(false);
    expect(debeReemplazar("llegue", "manual")).toBe(false);
  });
  it("la permanencia del técnico gana siempre, también sobre lo manual (el punto se pudo mover)", () => {
    expect(debeReemplazar("permanencia", "manual")).toBe(true);
    expect(debeReemplazar("permanencia", "permanencia")).toBe(true);
  });
  it("el coordinador puede mover cualquiera", () => {
    expect(debeReemplazar("manual", "permanencia")).toBe(true);
  });
});

describe("puntos: datos que llegan", () => {
  it("rumbo de 0 a 359 enteros", () => {
    expect(rumboSchema.safeParse({ rumbo: 0 }).success).toBe(true);
    expect(rumboSchema.safeParse({ rumbo: 359 }).success).toBe(true);
    expect(rumboSchema.safeParse({ rumbo: 360 }).success).toBe(false);
    expect(rumboSchema.safeParse({ rumbo: 12.5 }).success).toBe(false);
  });
  it("mover un punto pide lat y lng válidas", () => {
    expect(moverPuntoSchema.safeParse({ lat: 3.26, lng: -76.53 }).success).toBe(true);
    expect(moverPuntoSchema.safeParse({ lat: 100, lng: -76.53 }).success).toBe(false);
    expect(moverPuntoSchema.safeParse({ lat: 3.26 }).success).toBe(false);
  });
});
