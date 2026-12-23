import { describe, it, expect, vi } from "vitest";
import { motivoNoPuedeCambiar, motivoNoPuedeEnviar, motivoNoPuedeIniciarRuta, ESTADO_DESPUES } from "./visitas.controller";
import { enviarDesplazamientoSchema, llegueSchema } from "./seguimiento.schema";

vi.mock("../../db", () => ({ db: {} }));

const ticket = { estado: "abierto", tecnico_id: "tech-1", en_area_desarrollo: false };

describe("visitas: enviar a desplazamiento", () => {
  it("se puede con técnico asignado y sin otra visita abierta", () => {
    expect(motivoNoPuedeEnviar(ticket, false)).toBeNull();
  });

  it("no se puede sin técnico, resuelto, en Desarrollo o con otra visita abierta", () => {
    expect(motivoNoPuedeEnviar({ ...ticket, tecnico_id: null }, false)).toMatch(/asigna un técnico/);
    expect(motivoNoPuedeEnviar({ ...ticket, estado: "resuelto" }, false)).toMatch(/resuelto/);
    expect(motivoNoPuedeEnviar({ ...ticket, en_area_desarrollo: true }, false)).toMatch(/Desarrollo/);
    expect(motivoNoPuedeEnviar(ticket, true)).toMatch(/visita en curso/);
  });
});

describe("visitas: los pasos van en orden", () => {
  it("enviado → en ruta → en el punto → terminado", () => {
    expect(motivoNoPuedeCambiar("iniciar", "enviado")).toBeNull();
    expect(ESTADO_DESPUES.iniciar).toBe("en_ruta");
    expect(motivoNoPuedeCambiar("llegue", "en_ruta")).toBeNull();
    expect(ESTADO_DESPUES.llegue).toBe("en_sitio");
    expect(motivoNoPuedeCambiar("terminar", "en_sitio")).toBeNull();
    expect(ESTADO_DESPUES.terminar).toBe("terminado");
  });

  it("no se salta pasos", () => {
    expect(motivoNoPuedeCambiar("llegue", "enviado")).toMatch(/Iniciar ruta/);
    expect(motivoNoPuedeCambiar("terminar", "en_ruta")).toMatch(/Llegué al punto/);
    expect(motivoNoPuedeCambiar("iniciar", "en_ruta")).not.toBeNull();
  });

  it("se cancela si no ha terminado; una terminada o cancelada no cambia más", () => {
    for (const e of ["enviado", "en_ruta", "en_sitio"]) expect(motivoNoPuedeCambiar("cancelar", e)).toBeNull();
    for (const e of ["terminado", "cancelado"]) {
      expect(motivoNoPuedeCambiar("cancelar", e)).not.toBeNull();
      expect(motivoNoPuedeCambiar("iniciar", e)).not.toBeNull();
    }
  });
});

describe("visitas: datos que llegan", () => {
  it("enviar pide un id de ticket válido", () => {
    expect(enviarDesplazamientoSchema.safeParse({ incident_id: "no-es-id" }).success).toBe(false);
    expect(enviarDesplazamientoSchema.safeParse({ incident_id: "3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90" }).success).toBe(true);
  });

  it("'Llegué' funciona con o sin ubicación, pero no con coordenadas imposibles", () => {
    expect(llegueSchema.safeParse({}).success).toBe(true);
    expect(llegueSchema.safeParse({ lat: 4.6, lng: -74.08 }).success).toBe(true);
    expect(llegueSchema.safeParse({ lat: 200, lng: -74.08 }).success).toBe(false);
  });
});

describe("visitas: Iniciar ruta en cualquier ticket del técnico", () => {
  it("se puede en un ticket suyo, sin resolver y fuera de Desarrollo", () => {
    expect(motivoNoPuedeIniciarRuta(ticket, "tech-1")).toBeNull();
  });
  it("no se puede en tickets de otro, resueltos o en Desarrollo", () => {
    expect(motivoNoPuedeIniciarRuta(ticket, "tech-2")).toMatch(/no está asignado a ti/);
    expect(motivoNoPuedeIniciarRuta({ ...ticket, estado: "resuelto" }, "tech-1")).toMatch(/resuelto/);
    expect(motivoNoPuedeIniciarRuta({ ...ticket, en_area_desarrollo: true }, "tech-1")).toMatch(/Desarrollo/);
  });
});
