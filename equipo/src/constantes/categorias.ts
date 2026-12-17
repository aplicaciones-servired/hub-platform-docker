// Tipos de incidente. Deben coincidir con web/src/lib/categorias.ts, mobile/src/constants/categorias.ts
// y con CATEGORIAS_INCIDENTE / GRUPOS_CATEGORIA del backend.
// Los "codigo" NO se cambian nunca (están guardados en los tickets); el grupo y el texto sí.
// Grupos: "tecnologico" = Programas, "fisico" = Equipos o instalaciones, "infraestructura" = Infraestructura.

export type GrupoProblema = "fisico" | "tecnologico" | "infraestructura";

export const GRUPOS: { id: GrupoProblema; label: string }[] = [
  { id: "fisico", label: "Equipos o instalaciones" },
  { id: "infraestructura", label: "Infraestructura" },
  { id: "tecnologico", label: "Programas" },
];

export const CATEGORIAS: { codigo: string; label: string; tiempo: string; grupo: GrupoProblema }[] = [
  // Programas
  { codigo: "aplicativos", label: "Aplicativos (SIS, SuperFlex, Bnet...)", tiempo: "30 min", grupo: "tecnologico" },
  { codigo: "bloqueo_usuario", label: "Bloqueo de usuario / activación", tiempo: "30 min", grupo: "tecnologico" },
  { codigo: "otro", label: "Otro (programas)", tiempo: "", grupo: "tecnologico" },

  // Equipos o instalaciones
  { codigo: "instalacion_equipo", label: "Instalación y desinstalación de equipo", tiempo: "", grupo: "fisico" },
  { codigo: "cambio_hardware", label: "Cambio de hardware", tiempo: "", grupo: "fisico" },
  { codigo: "traslado_corresponsal", label: "Traslado de corresponsales", tiempo: "", grupo: "fisico" },
  { codigo: "danos_fisicos", label: "Daños físicos", tiempo: "", grupo: "fisico" },
  { codigo: "mantenimiento_preventivo", label: "Mantenimiento preventivo de equipos", tiempo: "", grupo: "fisico" },
  { codigo: "impresoras_pda", label: "Soporte PDA / impresoras", tiempo: "", grupo: "fisico" },
  { codigo: "otro_fisico", label: "Otro (equipos o instalaciones)", tiempo: "", grupo: "fisico" },

  // Infraestructura
  { codigo: "internet_vpn", label: "Internet / VPN", tiempo: "1 hora", grupo: "infraestructura" },
  { codigo: "problemas_red", label: "Problemas de red", tiempo: "", grupo: "infraestructura" },
  { codigo: "problemas_comunicacion", label: "Problemas de comunicación", tiempo: "", grupo: "infraestructura" },
  { codigo: "soporte_telecomunicaciones", label: "Soporte de telecomunicaciones", tiempo: "", grupo: "infraestructura" },
  { codigo: "energia", label: "Energía", tiempo: "", grupo: "infraestructura" },
  { codigo: "baterias", label: "Baterías", tiempo: "", grupo: "infraestructura" },
  { codigo: "mto_radios_cctv", label: "Mantenimiento de radios y CCTV", tiempo: "", grupo: "infraestructura" },
  { codigo: "entrega_videos_cctv", label: "Entrega de videos CCTV", tiempo: "", grupo: "infraestructura" },
  { codigo: "revision_grabacion", label: "Revisión de grabación", tiempo: "", grupo: "infraestructura" },
  { codigo: "otro_infraestructura", label: "Otro (infraestructura)", tiempo: "", grupo: "infraestructura" },
];

export function getCategoriaLabel(codigo?: string | null): string {
  return CATEGORIAS.find((c) => c.codigo === codigo)?.label ?? "Sin tipo";
}