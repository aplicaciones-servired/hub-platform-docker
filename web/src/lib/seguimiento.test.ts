import { describe, it, expect } from "vitest";
import {
  nombrePunto,
  detallePunto,
  estadoTecnico,
  haceCuanto,
  hoyColombia,
  ordenarTecnicos,
  tramosDelDia,
  colorTramo,
  salidaDe,
  lineaDeTiempo,
  codigoTicket,
  formatoDuracion,
  tiempoResolviendo,
  totalesDelDia,
  recorridosPorTicket,
  recorridoPorDefecto,
  puntoDelRecorrido,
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
    expect(estadoTecnico(tecnico({}), ahora)).toEqual({ texto: "En ruta · ubicación hace 20 s", color: COLOR.conectado });
  });
  it("sin señal → gris", () => {
    const r = estadoTecnico(
      tecnico({ conectado: false, ultima_ubicacion: { lat: 4.6, lng: -74.08, precision_m: null, tomada_at: "2026-12-21T14:50:00.000Z" } }),
      ahora
    );
    expect(r.texto).toBe("Sin señal · última ubicación hace 10 min");
    expect(r.color).toBe(COLOR.sinSenal);
  });
  it("sin recorrido = en la sede", () => {
    expect(estadoTecnico(tecnico({ en_jornada: false, conectado: false }), ahora).texto).toBe("En la sede");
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
      jornadas: [{ id: "j", inicio_at: "2026-12-21T13:10:00.000Z", fin_at: "2026-12-21T22:00:00.000Z" }],
      visitas: [b, a, sinIniciar],
    });
    expect(e.map((x) => x.texto)).toEqual([
      "Salió desde la sede hacia Punto A",
      "Llegó a Punto A",
      `Resolvió ${codigoTicket("t")} (tardó 40 min)`,
      "Salió desde Calle 10 5-20, Cali hacia Punto B",
      "Llegó a la sede (terminó el recorrido)",
    ]);
    expect(e[0].numero).toBe(1);
    expect(e[3].numero).toBe(2);
  });

  it("tiempo resolviendo: de Llegué al punto a resolverlo", () => {
    expect(tiempoResolviendo(a)).toBe(40 * 60 * 1000);
    expect(tiempoResolviendo(b)).toBeNull(); // todavía no lo resuelve
  });

  it("totales del día: recorrido, en camino y resolviendo", () => {
    const t = totalesDelDia({
      jornadas: [{ id: "j", inicio_at: "2026-12-21T13:10:00.000Z", fin_at: "2026-12-21T15:10:00.000Z" }],
      visitas: [a],
    });
    expect(formatoDuracion(t.recorrido)).toBe("2 h 00 min");
    expect(formatoDuracion(t.enCamino)).toBe("30 min");
    expect(formatoDuracion(t.resolviendo)).toBe("40 min");
  });

  it("agrupa el día por ticket: cada uno con sus pasos y el regreso a la sede con el último", () => {
    const aResuelto = { ...a };
    const bResuelto = { ...b, estado: "terminado" as const, llegada_at: "2026-12-21T14:50:00.000Z", fin_at: "2026-12-21T15:00:00.000Z" };
    const r = recorridosPorTicket({
      jornadas: [{ id: "j", inicio_at: "2026-12-21T13:10:00.000Z", fin_at: "2026-12-21T15:20:00.000Z" }],
      visitas: [bResuelto, aResuelto],
    });
    expect(r.map((x) => x.visita.id)).toEqual(["a", "b"]);
    // El primero va de su salida hasta que sale hacia el segundo
    expect(r[0].hasta).toBe(b.inicio_at);
    expect(r[0].eventos.map((e) => e.tipo)).toEqual(["salida", "llegada", "fin"]);
    // El último incluye la llegada a la sede
    expect(r[1].eventos.map((e) => e.tipo)).toEqual(["salida", "llegada", "fin", "sede"]);
    expect(r[1].hasta).toBe("2026-12-21T15:20:00.000Z");
    expect(r.every((x) => !x.actual)).toBe(true);
    // Sin ninguno en curso, se muestra el último
    expect(recorridoPorDefecto(r)?.visita.id).toBe("b");
  });

  it("por defecto muestra el ticket que va ahora, y sus puntos son solo los de su horario", () => {
    const r = recorridosPorTicket(
      { jornadas: [{ id: "j", inicio_at: "2026-12-21T13:10:00.000Z", fin_at: null }], visitas: [a, b] },
      ahora
    );
    const actual = recorridoPorDefecto(r)!;
    expect(actual.visita.id).toBe("b");
    expect(actual.actual).toBe(true);
    expect(actual.hasta).toBeNull();
    expect(puntoDelRecorrido({ tomada_at: "2026-12-21T14:45:00.000Z" }, actual)).toBe(true);
    expect(puntoDelRecorrido({ tomada_at: "2026-12-21T13:30:00.000Z" }, actual)).toBe(false);
    expect(puntoDelRecorrido({ tomada_at: "2026-12-21T13:30:00.000Z" }, r[0])).toBe(true);
  });

  it("formato de duración", () => {
    expect(formatoDuracion(20 * 1000)).toBe("menos de 1 min");
    expect(formatoDuracion(65 * 60 * 1000)).toBe("1 h 05 min");
  });
});

describe("puntos de venta", () => {
  it("nombre con la sucursal y el detalle de dónde salió la ubicación", () => {
    expect(nombrePunto({ sucursal: "315", nombre: "La Virgen" })).toBe("315 · La Virgen");
    expect(detallePunto({ origen: "permanencia", actualizada_at: "2026-12-29T20:00:00.000Z", actualizada_por: "Andrés" })).toBe(
      "Confirmado el 29/12 por Andrés"
    );
    // A las 8 p. m. del 31 en Colombia ya es 1 de enero en UTC: debe decir 31/12
    expect(detallePunto({ origen: "manual", actualizada_at: "2027-01-01T01:00:00.000Z", actualizada_por: null })).toBe(
      "Ajustado a mano el 31/12"
    );
    expect(detallePunto({ origen: null })).toBe("Sin ubicación");
  });
});

