import { describe, it, expect } from "vitest";
import { getDateRange } from "./utils";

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