import { describe, it, expect } from "vitest";
import { responsableDe, esDeDesarrollo, resueltoPorLegible } from "./responsable";

describe("columna TI / Desarrollo", () => {
  it("TI: el técnico, o Sin asignar", () => {
    expect(responsableDe({ area: "TI", agente: "Carlos Ruiz" })).toBe("Carlos Ruiz");
    expect(responsableDe({ area: "TI", agente: null })).toBe("Sin asignar");
  });
  it("Desarrollo: el nombre del desarrollador que lo tomó, marcado", () => {
    expect(responsableDe({ area: "Desarrollo", agente: "Área de Desarrollo", atendido_por_nombre: "Laura Gómez" })).toBe("Laura Gómez (Desarrollo)");
  });
  it("Desarrollo resuelto sin dato de quién lo tomó: sale de 'Resuelto por'", () => {
    expect(responsableDe({ en_area_desarrollo: true, resuelto_por: "Área de Desarrollo: Laura Gómez" })).toBe("Laura Gómez (Desarrollo)");
  });
  it("Desarrollo sin tomar", () => {
    expect(responsableDe({ area: "Desarrollo" })).toBe("Área de Desarrollo (sin tomar)");
  });
  it("reconoce a los de Desarrollo y escribe 'Resuelto por' igual", () => {
    expect(esDeDesarrollo("Laura Gómez (Desarrollo)")).toBe(true);
    expect(esDeDesarrollo("Carlos Ruiz")).toBe(false);
    expect(resueltoPorLegible("Área de Desarrollo: Laura Gómez")).toBe("Laura Gómez (Desarrollo)");
    expect(resueltoPorLegible("Carlos Ruiz")).toBe("Carlos Ruiz");
  });
});
