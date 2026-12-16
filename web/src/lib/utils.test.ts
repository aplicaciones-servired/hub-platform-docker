import { describe, it, expect } from "vitest";
import { getDateRange, hasFullAccess } from "./utils";

describe("getDateRange", () => {
  it("'all' no pone fechas: muestra todos los tickets", () => {
    expect(getDateRange("all")).toEqual({ start: "", end: "" });
  });

  it("'30d' pone un rango de fechas", () => {
    const rango = getDateRange("30d");
    expect(rango.start).not.toBe("");
    expect(rango.end).not.toBe("");
  });
});

describe("hasFullAccess", () => {
  it("da acceso total al admin y al desarrollador con documento 1001060235", () => {
    expect(hasFullAccess({ rol: "admin", documento: "123456789" })).toBe(true);
    expect(hasFullAccess({ rol: "desarrollador", documento: "1001060235" })).toBe(true);
    expect(hasFullAccess({ rol: "desarrollador", documento: "999999999" })).toBe(false);
    expect(hasFullAccess({ rol: "tecnico", documento: "1001060235" })).toBe(false);
    expect(hasFullAccess({ rol: "user", documento: "1001060235" })).toBe(false);
    expect(hasFullAccess(null)).toBe(false);
  });
});