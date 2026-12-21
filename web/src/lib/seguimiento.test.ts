import { describe, it, expect } from "vitest";
import { estadoTecnico, haceCuanto, hoyColombia, ordenarTecnicos, COLOR, type TecnicoMapa } from "./seguimiento";

const ahora = new Date("2026-12-21T15:00:00.000Z");
const tecnico = (x: Partial<TecnicoMapa>): TecnicoMapa => ({
  id: "1",
  nombre: "Ana",
  en_jornada: true,
  jornada_inicio: "2026-12-21T13:00:00.000Z",
  conectado: true,
  ultima_ubicacion: { lat: 4.6, lng: -74.08, precision_m: 10, tomada_at: "2026-12-21T14:59:40.000Z" },
  visitas: [],
  ...x,
});

describe("seguimiento: estado del técnico", () => {
  it("conectado → verde con hace cuánto", () => {
    expect(estadoTecnico(tecnico({}), ahora)).toEqual({ texto: "En jornada · ubicación hace 20 s", color: COLOR.conectado });
  });
  it("sin señal → gris", () => {
    const r = estadoTecnico(
      tecnico({ conectado: false, ultima_ubicacion: { lat: 4.6, lng: -74.08, precision_m: null, tomada_at: "2026-12-21T14:50:00.000Z" } }),
      ahora
    );
    expect(r.texto).toBe("Sin señal · última ubicación hace 10 min");
    expect(r.color).toBe(COLOR.sinSenal);
  });
  it("sin jornada", () => {
    expect(estadoTecnico(tecnico({ en_jornada: false, conectado: false }), ahora).texto).toBe("Sin jornada iniciada");
  });
});

describe("seguimiento: tiempos", () => {
  it("hace cuánto en s, min y h", () => {
    expect(haceCuanto(new Date("2026-12-21T14:59:50.000Z"), ahora)).toBe("hace 10 s");
    expect(haceCuanto(new Date("2026-12-21T14:57:00.000Z"), ahora)).toBe("hace 3 min");
    expect(haceCuanto(new Date("2026-12-21T12:00:00.000Z"), ahora)).toBe("hace 3 h");
  });
  it("el día es el de Colombia (a las 8 p. m. sigue siendo hoy)", () => {
    expect(hoyColombia(new Date("2026-12-22T01:00:00.000Z"))).toBe("2026-12-21");
  });
});

describe("seguimiento: orden de la lista", () => {
  it("conectados primero, luego en jornada sin señal, luego sin jornada", () => {
    const r = ordenarTecnicos([
      tecnico({ id: "c", nombre: "Carlos", en_jornada: false, conectado: false }),
      tecnico({ id: "b", nombre: "Beatriz", conectado: false }),
      tecnico({ id: "a", nombre: "Andrés" }),
    ]);
    expect(r.map((t) => t.id)).toEqual(["a", "b", "c"]);
  });
});
