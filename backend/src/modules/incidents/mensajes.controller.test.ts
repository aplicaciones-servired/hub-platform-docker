import { describe, it, expect, vi } from "vitest";
import { esEquipo, puedeVer, motivoNoPuedeEscribir, turnoDelPunto } from "./mensajes.controller";

vi.mock("../../db", () => ({ db: {} }));

const ticket = { user_id: "punto-1", tecnico_id: "tech-1", estado: "en_proceso", en_area_desarrollo: false };
const enArea = { ...ticket, tecnico_id: null, en_area_desarrollo: true };

describe("chat de seguimiento: permisos", () => {
  it("admin, técnico y desarrollador son equipo; el punto no", () => {
    expect(esEquipo("admin")).toBe(true);
    expect(esEquipo("tecnico")).toBe(true);
    expect(esEquipo("desarrollador")).toBe(true);
    expect(esEquipo("user")).toBe(false);
    expect(esEquipo("asesor")).toBe(false);
  });

  it("el punto ve solo su propio ticket", () => {
    expect(puedeVer(ticket, { userId: "punto-1", rol: "user" })).toBe(true);
    expect(puedeVer(ticket, { userId: "punto-2", rol: "user" })).toBe(false);
  });

  it("solo el técnico asignado escribe; los demás técnicos solo leen", () => {
    expect(motivoNoPuedeEscribir(ticket, { userId: "tech-1", rol: "tecnico" })).toBeNull();
    expect(motivoNoPuedeEscribir(ticket, { userId: "tech-2", rol: "tecnico" })).not.toBeNull();
    expect(puedeVer(ticket, { userId: "tech-2", rol: "tecnico" })).toBe(true);
  });

  it("el admin escribe en cualquier ticket abierto", () => {
    expect(motivoNoPuedeEscribir(ticket, { userId: "admin-1", rol: "admin" })).toBeNull();
    expect(motivoNoPuedeEscribir(enArea, { userId: "admin-1", rol: "admin" })).toBeNull();
  });

  it("el punto escribe en su ticket mientras esté abierto", () => {
    expect(motivoNoPuedeEscribir(ticket, { userId: "punto-1", rol: "user" })).toBeNull();
  });

  it("un ticket resuelto queda cerrado para todos", () => {
    const resuelto = { ...ticket, estado: "resuelto" };
    expect(motivoNoPuedeEscribir(resuelto, { userId: "admin-1", rol: "admin" })).not.toBeNull();
    expect(motivoNoPuedeEscribir(resuelto, { userId: "tech-1", rol: "tecnico" })).not.toBeNull();
    expect(motivoNoPuedeEscribir(resuelto, { userId: "punto-1", rol: "user" })).not.toBeNull();
  });
});

describe("chat de seguimiento: Área de Desarrollo", () => {
  const dev1 = { userId: "dev-1", rol: "desarrollador" };
  const dev2 = { userId: "dev-2", rol: "desarrollador" };

  it("todos los desarrolladores ven el ticket del área, pero sin tomarlo nadie escribe", () => {
    expect(puedeVer(enArea, dev1)).toBe(true);
    expect(puedeVer(enArea, dev2)).toBe(true);
    expect(motivoNoPuedeEscribir(enArea, dev1)).toBe("Toma el ticket para poder escribir");
  });

  it("solo el desarrollador que tomó el ticket escribe", () => {
    const tomado = { ...enArea, atendido_por_id: "dev-1" };
    expect(motivoNoPuedeEscribir(tomado, dev1)).toBeNull();
    expect(motivoNoPuedeEscribir(tomado, dev2)).toBe("Este ticket lo tiene otro desarrollador");
    expect(motivoNoPuedeEscribir(tomado, { userId: "admin-1", rol: "admin" })).toBeNull();
  });

  it("el desarrollador no ve tickets que nunca pasaron por el área", () => {
    expect(puedeVer(ticket, dev1)).toBe(false);
  });

  it("un ticket devuelto lo siguen viendo, pero ya no escriben", () => {
    expect(puedeVer(ticket, dev1, true)).toBe(true);
    expect(motivoNoPuedeEscribir(ticket, dev1)).not.toBeNull();
  });

  it("el técnico que lo envió al área queda en solo lectura", () => {
    expect(puedeVer(enArea, { userId: "tech-1", rol: "tecnico" })).toBe(true);
    expect(motivoNoPuedeEscribir(enArea, { userId: "tech-1", rol: "tecnico" })).not.toBeNull();
  });

  it("el desarrollador autorizado (1001060235) ve y escribe en cualquier ticket no resuelto", () => {
    const devFull = { userId: "dev-full", rol: "desarrollador", documento: "1001060235" };
    expect(puedeVer(ticket, devFull)).toBe(true);
    expect(puedeVer(enArea, devFull)).toBe(true);
    expect(motivoNoPuedeEscribir(ticket, devFull)).toBeNull();
    expect(motivoNoPuedeEscribir(enArea, devFull)).toBeNull();
    expect(motivoNoPuedeEscribir({ ...ticket, estado: "resuelto" }, devFull)).not.toBeNull();
  });
});

describe("chat de seguimiento: turno del punto", () => {
  const solicitud = { lado: "punto", requiere_respuesta: false };
  const informativo = { lado: "equipo", requiere_respuesta: false };
  const pideRespuesta = { lado: "equipo", requiere_respuesta: true };
  const delPunto = { lado: "punto", requiere_respuesta: false };

  it("después de reportar, el punto espera a que el técnico escriba", () => {
    expect(turnoDelPunto([solicitud]).motivo).not.toBeNull();
  });

  it("con un mensaje informativo, el punto solo lee", () => {
    expect(turnoDelPunto([solicitud, informativo]).motivo).not.toBeNull();
  });

  it("cuando le piden respuesta, el punto puede enviar hasta 3 mensajes", () => {
    expect(turnoDelPunto([solicitud, pideRespuesta])).toEqual({ motivo: null, restantes: 3 });
    expect(turnoDelPunto([solicitud, pideRespuesta, delPunto, delPunto])).toEqual({ motivo: null, restantes: 1 });
    expect(turnoDelPunto([solicitud, pideRespuesta, delPunto, delPunto, delPunto]).motivo).not.toBeNull();
  });

  it("si llega un mensaje normal ANTES de que el punto conteste, el pedido sigue abierto", () => {
    expect(turnoDelPunto([solicitud, pideRespuesta, informativo])).toEqual({ motivo: null, restantes: 3 });
    expect(turnoDelPunto([solicitud, pideRespuesta, informativo, delPunto])).toEqual({ motivo: null, restantes: 2 });
  });

  it("si el punto ya contestó y el equipo responde con un mensaje normal, el turno se cierra", () => {
    expect(turnoDelPunto([solicitud, pideRespuesta, delPunto, informativo]).motivo).not.toBeNull();
  });

  it("cuando el técnico vuelve a pedir respuesta, el punto tiene otros 3", () => {
    const chat = [solicitud, pideRespuesta, delPunto, delPunto, delPunto, pideRespuesta];
    expect(turnoDelPunto(chat)).toEqual({ motivo: null, restantes: 3 });
  });
});