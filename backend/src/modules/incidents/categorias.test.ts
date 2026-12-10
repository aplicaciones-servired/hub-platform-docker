import { describe, it, expect } from "vitest";
import { CATEGORIAS_INCIDENTE, GRUPOS_CATEGORIA } from "./incidents.schema";
// La web y la app del punto se revisan en web/src/lib/categorias.test.ts

describe("tipos de problema y sus 3 grupos", () => {
  it("hay 3 grupos: Programas, Equipos o instalaciones e Infraestructura", () => {
    expect(Object.keys(GRUPOS_CATEGORIA).sort()).toEqual(["fisico", "infraestructura", "tecnologico"]);
  });

  it("cada tipo está en un solo grupo y no falta ninguno", () => {
    const enGrupos = Object.values(GRUPOS_CATEGORIA).flat();
    expect(new Set(enGrupos).size).toBe(enGrupos.length);
    expect([...enGrupos].sort()).toEqual([...CATEGORIAS_INCIDENTE].sort());
  });

  it("Infraestructura tiene internet, red, comunicación, telecomunicaciones, energía, baterías y CCTV", () => {
    expect([...GRUPOS_CATEGORIA.infraestructura]).toEqual(
      expect.arrayContaining([
        "internet_vpn",
        "problemas_red",
        "problemas_comunicacion",
        "soporte_telecomunicaciones",
        "energia",
        "baterias",
        "mto_radios_cctv",
        "entrega_videos_cctv",
        "revision_grabacion",
      ])
    );
  });
});
