import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import * as web from "./categorias";

// Se lee el archivo de mobile sin importarlo por Vite, para evitar que Vitest
// intente resolver mobile/tsconfig.json ("expo/tsconfig.base") cuando
// mobile/node_modules aún no está instalado.
const mobileCategoriasSrc = fs.readFileSync(
  path.resolve(__dirname, "../../../mobile/src/constants/categorias.ts"),
  "utf8"
);

function parseMobileGrupos(src: string): string[] {
  const block = src.match(/export const GRUPOS[\s\S]*?=\s*\[([\s\S]*?)\];/)?.[1] ?? "";
  return Array.from(block.matchAll(/\bid:\s*"([^"]+)"/g), (m) => m[1]);
}

function parseMobileCategorias(src: string): { codigo: string; grupo: string }[] {
  const block = src.match(/export const CATEGORIAS[\s\S]*?=\s*\[([\s\S]*?)\];/)?.[1] ?? "";
  return Array.from(
    block.matchAll(/\{[^}]*\bcodigo:\s*"([^"]+)"[^}]*\bgrupo:\s*"([^"]+)"[^}]*\}/g),
    (m) => ({ codigo: m[1], grupo: m[2] })
  );
}

// Mismo reparto que GRUPOS_CATEGORIA del backend (backend/src/modules/incidents/incidents.schema.ts)
const ESPERADO: Record<string, string[]> = {
  tecnologico: ["aplicativos", "bloqueo_usuario", "otro"],
  fisico: [
    "instalacion_equipo",
    "cambio_hardware",
    "traslado_corresponsal",
    "danos_fisicos",
    "mantenimiento_preventivo",
    "impresoras_pda",
    "otro_fisico",
  ],
  infraestructura: [
    "internet_vpn",
    "problemas_red",
    "problemas_comunicacion",
    "soporte_telecomunicaciones",
    "energia",
    "baterias",
    "mto_radios_cctv",
    "entrega_videos_cctv",
    "revision_grabacion",
    "otro_infraestructura",
  ],
};

describe("tipos de problema en la web y en la app del punto", () => {
  it("las dos tienen los 3 grupos", () => {
    expect(web.GRUPOS.map((g) => g.id).sort()).toEqual(["fisico", "infraestructura", "tecnologico"]);
    expect(parseMobileGrupos(mobileCategoriasSrc).sort()).toEqual([
      "fisico",
      "infraestructura",
      "tecnologico",
    ]);
  });

  it("cada tipo está en el mismo grupo que en el backend", () => {
    const listas: { codigo: string; grupo: string }[][] = [
      web.CATEGORIAS,
      parseMobileCategorias(mobileCategoriasSrc),
    ];
    for (const lista of listas) {
      const porGrupo: Record<string, string[]> = {};
      for (const c of lista) (porGrupo[c.grupo] ??= []).push(c.codigo);
      for (const g of Object.keys(ESPERADO)) {
        expect((porGrupo[g] ?? []).sort()).toEqual([...ESPERADO[g]].sort());
      }
    }
  });
});
