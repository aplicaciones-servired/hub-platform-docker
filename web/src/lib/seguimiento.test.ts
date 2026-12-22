import { describe, it, expect } from "vitest";
import {
  estadoTecnico,
  haceCuanto,
  hoyColombia,
  ordenarTecnicos,
  tramosDelDia,
  colorTramo,
  salidaDe,
  lineaDeTiempo,
  COLOR,
  type TecnicoMapa,
  type VisitaMapa,
} from "./seguimiento";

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

describe("seguimiento: tramos y línea de tiempo del día", () => {
  const visita = (x: Partial<VisitaMapa>): VisitaMapa => ({
    id: "v",
    estado: "terminado",
    enviado_at: "2026-12-21T12:00:00.000Z",
    inicio_at: null,
    llegada_at: null,
    fin_at: null,
    incident_id: "t",
    punto_venta: "Punto",
    descripcion: "",
    punto_lat: null,
    punto_lng: null,
    ...x,
  });
  const a = visita({
    id: "a",
    punto_venta: "Punto A",
    inicio_at: "2026-12-21T13:10:00.000Z",
    llegada_at: "2026-12-21T13:40:00.000Z",
    fin_at: "2026-12-21T14:20:00.000Z",
    sale_de_sede: true,
  });
  const b = visita({
    id: "b",
    punto_venta: "Punto B",
    estado: "en_ruta",
    inicio_at: "2026-12-21T14:30:00.000Z",
    inicio_direccion: "Calle 10 5-20, Cali",
    sale_de_sede: false,
  });
  const sinIniciar = visita({ id: "c", punto_venta: "Punto C", estado: "enviado" });

  it("numera los tramos por hora de salida y les da color; los no iniciados no cuentan", () => {
    const t = tramosDelDia([b, sinIniciar, a]);
    expect(t.map((x) => [x.visita.id, x.numero])).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
    expect(t[0].color).toBe(colorTramo(1));
    expect(colorTramo(9)).toBe(colorTramo(1)); // los colores se repiten
  });

  it("dice desde dónde salió: la sede o la dirección", () => {
    expect(salidaDe(a)).toBe("la sede");
    expect(salidaDe(b)).toBe("Calle 10 5-20, Cali");
    expect(salidaDe(sinIniciar)).toBe("");
  });

  it("arma la línea de tiempo en orden, de la sede a la sede", () => {
    const e = lineaDeTiempo({
      jornadas: [{ id: "j", inicio_at: "2026-12-21T13:00:00.000Z", fin_at: "2026-12-21T22:00:00.000Z" }],
      visitas: [b, a, sinIniciar],
    });
    expect(e.map((x) => x.texto)).toEqual([
      "Inició la jornada",
      "Salió desde la sede hacia Punto A",
      "Llegó a Punto A",
      "Terminó en Punto A",
      "Salió desde Calle 10 5-20, Cali hacia Punto B",
      "Regresó a la sede (terminó la jornada)",
    ]);
    expect(e[1].numero).toBe(1);
    expect(e[4].numero).toBe(2);
  });
});
