import { describe, it, expect, vi } from "vitest";
import { estaEnLaSede, RADIO_SEDE_M } from "./sede";
import { iniciarVisitaSchema, sedeSchema } from "./seguimiento.schema";

vi.mock("../../db", () => ({ db: {} }));

const sede = { lat: 4.5981, lng: -74.0758 };

describe("sede: ¿el tramo sale de la sede?", () => {
  it("sí, si el técnico está a 150 m o menos", () => {
    expect(RADIO_SEDE_M).toBe(150);
    expect(estaEnLaSede({ lat: sede.lat + 0.0009, lng: sede.lng }, sede)).toBe(true); // ~100 m
  });
  it("no, si está más lejos", () => {
    expect(estaEnLaSede({ lat: sede.lat + 0.0027, lng: sede.lng }, sede)).toBe(false); // ~300 m
  });
  it("no se sabe si falta la sede o la ubicación", () => {
    expect(estaEnLaSede(null, sede)).toBeNull();
    expect(estaEnLaSede({ lat: 4.6, lng: -74.08 }, null)).toBeNull();
  });
});

describe("sede y salida: datos que llegan", () => {
  it("la sede necesita latitud y longitud válidas", () => {
    expect(sedeSchema.safeParse(sede).success).toBe(true);
    expect(sedeSchema.safeParse({ lat: 4.6 }).success).toBe(false);
    expect(sedeSchema.safeParse({ lat: 100, lng: -74 }).success).toBe(false);
  });
  it("'Iniciar ruta' funciona con o sin ubicación y dirección", () => {
    expect(iniciarVisitaSchema.safeParse({}).success).toBe(true);
    expect(iniciarVisitaSchema.safeParse({ lat: 4.6, lng: -74.08, direccion: "Cra 5 # 10-20, Cali" }).success).toBe(true);
    expect(iniciarVisitaSchema.safeParse({ direccion: "x".repeat(301) }).success).toBe(false);
  });
});
