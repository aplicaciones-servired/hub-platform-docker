import { describe, it, expect, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { soloAdmin, adminOnly, equipoOnly, hasFullAccess } from "./admin";

function probar(middleware: (req: Request, res: Response, next: NextFunction) => void, rol?: string, documento?: string) {
  const status = vi.fn().mockReturnThis();
  const json = vi.fn();
  const next = vi.fn();
  const req = { user: rol ? { userId: "u-1", rol, documento } : undefined } as unknown as Request;
  middleware(req, { status, json } as unknown as Response, next);
  return { pasa: next.mock.calls.length === 1, status };
}

describe("permisos por rol", () => {
  it("soloAdmin: solo entra el administrador", () => {
    expect(probar(soloAdmin, "admin").pasa).toBe(true);
    for (const rol of ["tecnico", "desarrollador", "user"]) {
      const r = probar(soloAdmin, rol);
      expect(r.pasa).toBe(false);
      expect(r.status).toHaveBeenCalledWith(403);
    }
    expect(probar(soloAdmin).pasa).toBe(false);
  });

  it("adminOnly: admin y técnico", () => {
    expect(probar(adminOnly, "admin").pasa).toBe(true);
    expect(probar(adminOnly, "tecnico").pasa).toBe(true);
    expect(probar(adminOnly, "desarrollador").pasa).toBe(false);
  });

  it("equipoOnly: admin, técnico y desarrollador; el punto no", () => {
    for (const rol of ["admin", "tecnico", "desarrollador"]) expect(probar(equipoOnly, rol).pasa).toBe(true);
    expect(probar(equipoOnly, "user").pasa).toBe(false);
  });

  it("hasFullAccess y rutas admin para desarrollador 1001060235", () => {
    expect(hasFullAccess({ rol: "desarrollador", documento: "1001060235" })).toBe(true);
    expect(hasFullAccess({ rol: "desarrollador", documento: "999999999" })).toBe(false);
    expect(hasFullAccess({ rol: "user", documento: "1001060235" })).toBe(false);

    expect(probar(soloAdmin, "desarrollador", "1001060235").pasa).toBe(true);
    expect(probar(adminOnly, "desarrollador", "1001060235").pasa).toBe(true);

    expect(probar(soloAdmin, "desarrollador", "999999999").status).toHaveBeenCalledWith(403);
    expect(probar(adminOnly, "desarrollador", "999999999").status).toHaveBeenCalledWith(403);
    expect(probar(soloAdmin, "user", "1001060235").status).toHaveBeenCalledWith(403);
    expect(probar(adminOnly, "user", "1001060235").status).toHaveBeenCalledWith(403);
  });
});
