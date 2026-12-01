// Tipos de incidente. Deben coincidir con mobile/src/constants/categorias.ts
// y con CATEGORIAS_INCIDENTE del backend.
// "grupo": "fisico" = el técnico va al punto; "tecnologico" = se resuelve a distancia.

export type GrupoProblema = "fisico" | "tecnologico";

export const GRUPOS: { id: GrupoProblema; label: string }[] = [
  { id: "fisico", label: "Equipos o instalaciones" },
  { id: "tecnologico", label: "Programas o internet" },
];

export const CATEGORIAS: { codigo: string; label: string; tiempo: string; grupo: GrupoProblema }[] = [
  // Programas o internet
  { codigo: "aplicativos", label: "Aplicativos (SIS, SuperFlex, Bnet...)", tiempo: "30 min", grupo: "tecnologico" },
  { codigo: "bloqueo_usuario", label: "Bloqueo de usuario / activación", tiempo: "30 min", grupo: "tecnologico" },
  { codigo: "internet_vpn", label: "Internet / VPN", tiempo: "1 hora", grupo: "tecnologico" },
  { codigo: "otro", label: "Otro (programas o internet)", tiempo: "", grupo: "tecnologico" },

  // Equipos o instalaciones
  { codigo: "instalacion_equipo", label: "Instalación y desinstalación de equipo", tiempo: "", grupo: "fisico" },
  { codigo: "cambio_hardware", label: "Cambio de hardware", tiempo: "", grupo: "fisico" },
  { codigo: "traslado_corresponsal", label: "Traslado de corresponsales", tiempo: "", grupo: "fisico" },
  { codigo: "danos_fisicos", label: "Daños físicos", tiempo: "", grupo: "fisico" },
  { codigo: "problemas_red", label: "Problemas de red", tiempo: "", grupo: "fisico" },
  { codigo: "problemas_comunicacion", label: "Problemas de comunicación", tiempo: "", grupo: "fisico" },
  { codigo: "mantenimiento_preventivo", label: "Mantenimiento preventivo de equipos", tiempo: "", grupo: "fisico" },
  { codigo: "mto_radios_cctv", label: "Mantenimiento de radios y CCTV", tiempo: "", grupo: "fisico" },
  { codigo: "entrega_videos_cctv", label: "Entrega de videos CCTV", tiempo: "", grupo: "fisico" },
  { codigo: "revision_grabacion", label: "Revisión de grabación", tiempo: "", grupo: "fisico" },
  { codigo: "impresoras_pda", label: "Soporte PDA / impresoras", tiempo: "", grupo: "fisico" },
  { codigo: "soporte_telecomunicaciones", label: "Soporte de telecomunicaciones", tiempo: "", grupo: "fisico" },
  { codigo: "baterias", label: "Baterías", tiempo: "", grupo: "fisico" },
  { codigo: "energia", label: "Energía", tiempo: "", grupo: "fisico" },
  { codigo: "otro_fisico", label: "Otro (equipos o instalaciones)", tiempo: "", grupo: "fisico" },
];

export function getCategoriaLabel(codigo?: string | null): string {
  return CATEGORIAS.find((c) => c.codigo === codigo)?.label ?? "Sin tipo";
}