import { describe, it, expect, vi } from "vitest";
import { EventEmitter } from "node:events";
import { avisarSeguimiento, eventosSeguimiento, oyentesSeguimiento } from "./eventos";

/** Un "res" y un "req" de mentiras: guardan lo que se escribe y simulan que el panel se desconecta */
function conexion() {
  const escrito: string[] = [];
  const cabeceras: Record<string, string> = {};
  const req = new EventEmitter();
  const res = {
    status: vi.fn().mockReturnThis(),
    setHeader: (k: string, v: string) => (cabeceras[k] = v),
    flushHeaders: vi.fn(),
    write: (t: string) => escrito.push(t),
  };
  return { req, res, escrito, cabeceras };
}

describe("seguimiento: avisos en tiempo real (SSE)", () => {
  it("el panel conectado recibe cada aviso al instante, con cabeceras que nginx no guarda en búfer", () => {
    const { req, res, escrito, cabeceras } = conexion();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    eventosSeguimiento(req as any, res as any);
    expect(cabeceras["Content-Type"]).toMatch(/text\/event-stream/);
    expect(cabeceras["X-Accel-Buffering"]).toBe("no");

    avisarSeguimiento({ tipo: "ubicacion", tecnico_id: "t1", punto: { lat: 3.26, lng: -76.53, tomada_at: "2026-12-29T15:00:00.000Z" } });
    const aviso = escrito.find((t) => t.startsWith("data: "));
    expect(aviso).toBeDefined();
    expect(JSON.parse(aviso!.slice(6))).toMatchObject({ tipo: "ubicacion", tecnico_id: "t1" });
    req.emit("close");
  });

  it("al desconectarse el panel, deja de escuchar (no se acumulan oyentes)", () => {
    const antes = oyentesSeguimiento();
    const { req, res } = conexion();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    eventosSeguimiento(req as any, res as any);
    expect(oyentesSeguimiento()).toBe(antes + 1);
    req.emit("close");
    expect(oyentesSeguimiento()).toBe(antes);
  });
});
