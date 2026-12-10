import { describe, it, expect } from "vitest";
import * as web from "./categorias";
// La app del punto debe tener exactamente los mismos tipos y grupos que la web
import * as app from "../../../mobile/src/constants/categorias";

// Mismo reparto que GRUPOS_CATEGORIA del backend (backend/src/modules/incidents/incidents.schema.ts)
const ESPERADO: Record<string, string[]> = {
  tecnologico: ["aplicativos", "bloqueo_usuario", "otro"],
  fisico: ["instalacion_equipo", "cambio_hardware", "traslado_corresponsal", "danos_fisicos", "mantenimiento_preventivo", "impresoras_pda", "otro_fisico"],
  infraestructura: [
    "internet_vpn", "problemas_red", "problemas_comunicacion", "soporte_telecomunicaciones", "energia",
    "baterias", "mto_radios_cctv", "entrega_videos_cctv", "revision_grabacion", "otro_infraestructura",
  ],
};

describe("tipos de problema en la web y en la app del punto", () => {
  it("las dos tienen los 3 grupos", () => {
    expect(web.GRUPOS.map((g) => g.id).sort()).toEqual(["fisico", "infraestructura", "tecnologico"]);
    expect(app.GRUPOS.map((g) => g.id).sort()).toEqual(["fisico", "infraestructura", "tecnologico"]);
  });

  it("cada tipo está en el mismo grupo que en el backend", () => {
    for (const lista of [web.CATEGORIAS, app.CATEGORIAS]) {
      const porGrupo: Record<string, string[]> = {};
      for (const c of lista) (porGrupo[c.grupo] ??= []).push(c.codigo);
      for (const g of Object.keys(ESPERADO)) expect(porGrupo[g].sort()).toEqual([...ESPERADO[g]].sort());
    }
  });
});
