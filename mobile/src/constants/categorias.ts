// Tipos de incidente que puede elegir el punto de venta, separados en dos grupos.
// "codigo" es lo que se guarda en la base de datos (no cambiarlo nunca).
// "label" es el texto que ve la persona (se puede cambiar sin problema).
// "grupo": "fisico" = el técnico va al punto; "tecnologico" = se resuelve a distancia.
// Los problemas con equipos o instalaciones no llevan tiempo de respuesta.

export type GrupoProblema = "fisico" | "tecnologico";

export const GRUPOS: { id: GrupoProblema; titulo: string; ejemplo: string }[] = [
  {
    id: "fisico",
    titulo: "Problema con equipos o instalaciones",
    ejemplo: "Impresoras, PDA, cámaras, radios, energía, baterías… El técnico va al punto.",
  },
  {
    id: "tecnologico",
    titulo: "Problema con programas o internet",
    ejemplo: "SIS, SuperFlex, Bnet, usuario bloqueado, internet… Se resuelve a distancia.",
  },
];

export const CATEGORIAS: { codigo: string; label: string; tiempo: string; grupo: GrupoProblema }[] = [
  // Problemas con programas o internet (los que ya existían)
  { codigo: "aplicativos", label: "Problema aplicativos (SIS, SuperFlex, Bnet...)", tiempo: "30 minutos", grupo: "tecnologico" },
  { codigo: "bloqueo_usuario", label: "Problema bloqueo de usuario / activación", tiempo: "30 minutos", grupo: "tecnologico" },
  { codigo: "internet_vpn", label: "Problema falla de internet / VPN", tiempo: "1 hora", grupo: "tecnologico" },
  { codigo: "otro", label: "Otro problema con programas o internet", tiempo: "", grupo: "tecnologico" },

  // Problemas con equipos o instalaciones (el técnico va al punto)
  { codigo: "instalacion_equipo", label: "Instalación y desinstalación de equipo", tiempo: "", grupo: "fisico" },
  { codigo: "cambio_hardware", label: "Cambio de hardware", tiempo: "", grupo: "fisico" },
  { codigo: "traslado_corresponsal", label: "Traslado de corresponsales", tiempo: "", grupo: "fisico" },
  { codigo: "danos_fisicos", label: "Daños físicos", tiempo: "", grupo: "fisico" },
  { codigo: "problemas_red", label: "Problemas de red", tiempo: "", grupo: "fisico" },
  { codigo: "problemas_comunicacion", label: "Problemas de comunicación", tiempo: "", grupo: "fisico" },
  { codigo: "mantenimiento_preventivo", label: "Mantenimiento preventivo de equipos", tiempo: "", grupo: "fisico" },
  { codigo: "mto_radios_cctv", label: "Mantenimiento de radios y sistema CCTV", tiempo: "", grupo: "fisico" },
  { codigo: "entrega_videos_cctv", label: "Entrega de videos CCTV", tiempo: "", grupo: "fisico" },
  { codigo: "revision_grabacion", label: "Revisión de grabación", tiempo: "", grupo: "fisico" },
  { codigo: "impresoras_pda", label: "Soporte PDA / impresoras", tiempo: "", grupo: "fisico" },
  { codigo: "soporte_telecomunicaciones", label: "Soporte de telecomunicaciones", tiempo: "", grupo: "fisico" },
  { codigo: "baterias", label: "Baterías", tiempo: "", grupo: "fisico" },
  { codigo: "energia", label: "Energía", tiempo: "", grupo: "fisico" },
  { codigo: "otro_fisico", label: "Otro problema con equipos o instalaciones", tiempo: "", grupo: "fisico" },
];

// Busca el texto visible a partir del código: "energia" -> "Energía"
export function getCategoriaLabel(codigo?: string): string {
  return CATEGORIAS.find((c) => c.codigo === codigo)?.label ?? "Sin tipo";
}

// Grupo al que pertenece un tipo: "energia" -> "fisico"
export function getGrupoDeCategoria(codigo?: string): GrupoProblema | null {
  return CATEGORIAS.find((c) => c.codigo === codigo)?.grupo ?? null;
}