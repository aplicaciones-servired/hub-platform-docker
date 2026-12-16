import { describe, it, expect, afterEach } from "vitest";
import { env } from "../config/env";
import { tienePermisosAdmin, puedeComoAdmin, puedeComoAdminOTecnico } from "./permisos";

describe("permisos de admin por documento (ADMIN_EXTRA_DOCUMENTOS)", () => {
  const original = [...env.ADMIN_EXTRA_DOCUMENTOS];
  afterEach(() => {
    env.ADMIN_EXTRA_DOCUMENTOS.splice(0, env.ADMIN_EXTRA_DOCUMENTOS.length, ...original);
  });

  it("con la variable vacía nadie extra tiene permisos de admin", () => {
    env.ADMIN_EXTRA_DOCUMENTOS.splice(0);
    expect(tienePermisosAdmin("1001060235")).toBe(false);
    expect(puedeComoAdmin({ rol: "desarrollador", documento: "1001060235" })).toBe(false);
    expect(puedeComoAdmin({ rol: "admin", documento: "1" })).toBe(true);
  });

  it("la cédula de la lista puede como admin sin importar su rol", () => {
    env.ADMIN_EXTRA_DOCUMENTOS.splice(0, env.ADMIN_EXTRA_DOCUMENTOS.length, "1001060235");
    expect(puedeComoAdmin({ rol: "desarrollador", documento: "1001060235" })).toBe(true);
    expect(puedeComoAdminOTecnico({ rol: "desarrollador", documento: "1001060235" })).toBe(true);
  });

  it("otro desarrollador sigue igual", () => {
    env.ADMIN_EXTRA_DOCUMENTOS.splice(0, env.ADMIN_EXTRA_DOCUMENTOS.length, "1001060235");
    expect(puedeComoAdmin({ rol: "desarrollador", documento: "999" })).toBe(false);
    expect(puedeComoAdminOTecnico({ rol: "desarrollador", documento: "999" })).toBe(false);
    expect(puedeComoAdminOTecnico({ rol: "tecnico", documento: "999" })).toBe(true);
  });
});
