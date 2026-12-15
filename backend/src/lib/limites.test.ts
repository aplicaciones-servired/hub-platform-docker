import { describe, it, expect, vi } from "vitest";
import type { Request } from "express";

vi.mock("./jwt", () => ({
  extractToken: (req: Request) => (req.headers.authorization ? String(req.headers.authorization).slice(7) : null),
  verifyToken: (t: string) => {
    if (t === "valido") return { userId: "punto-7" };
    throw new Error("token inválido");
  },
}));

import { claveDeLimite } from "./limites";

const req = (extra: Record<string, unknown>) => ({ ip: "190.1.2.3", headers: {}, ...extra }) as unknown as Request;

describe("a quién se le cuenta el límite de peticiones", () => {
  it("con sesión ya verificada: a la persona", () => {
    expect(claveDeLimite(req({ user: { userId: "u-1" } }))).toBe("u:u-1");
  });
  it("con token válido (antes de verificar la sesión): a la persona", () => {
    expect(claveDeLimite(req({ headers: { authorization: "Bearer valido" } }))).toBe("u:punto-7");
  });
  it("dos puntos con la MISMA IP tienen cupos distintos", () => {
    expect(claveDeLimite(req({ user: { userId: "a" } }))).not.toBe(claveDeLimite(req({ user: { userId: "b" } })));
  });
  it("sin sesión o con token inválido: a la IP", () => {
    expect(claveDeLimite(req({}))).toBe("ip:190.1.2.3");
    expect(claveDeLimite(req({ headers: { authorization: "Bearer malo" } }))).toBe("ip:190.1.2.3");
  });
});
