// Tipos de incidente que puede elegir el punto de venta, separados en tres grupos.
// "codigo" es lo que se guarda en la base de datos (no cambiarlo nunca).
// "label" es el texto que ve la persona (se puede cambiar sin problema).
// Grupos: "tecnologico" = Programas (se resuelve a distancia),
// "fisico" = Equipos o instalaciones (el técnico va al punto), "infraestructura" = Infraestructura.

export type GrupoProblema = "fisico" | "tecnologico" | "infraestructura";

export const GRUPOS: { id: GrupoProblema; titulo: string; ejemplo: string }[] = [
  {
    id: "fisico",
    titulo: "Problema con equipos o instalaciones",
    ejemplo: "Impresoras, PDA, instalación, daños… El técnico va al punto.",
  },
  {
    id: "infraestructura",
    titulo: "Problema de infraestructura",
    ejemplo: "Internet, red, energía, baterías, radios y cámaras (CCTV)…",
  },
  {
    id: "tecnologico",
    titulo: "Problema con programas",
    ejemplo: "SIS, SuperFlex, Bnet, usuario bloqueado… Se resuelve a distancia.",
  },
];

export const CATEGORIAS: { codigo: string; label: string; tiempo: string; grupo: GrupoProblema }[] = [
  // Programas
  { codigo: "aplicativos", label: "Problema aplicativos (SIS, SuperFlex, Bnet...)", tiempo: "30 minutos", grupo: "tecnologico" },
  { codigo: "bloqueo_usuario", label: "Problema bloqueo de usuario / activación", tiempo: "30 minutos", grupo: "tecnologico" },
  { codigo: "otro", label: "Otro problema con programas", tiempo: "", grupo: "tecnologico" },

  // Equipos o instalaciones (el técnico va al punto)
  { codigo: "instalacion_equipo", label: "Instalación y desinstalación de equipo", tiempo: "", grupo: "fisico" },
  { codigo: "cambio_hardware", label: "Cambio de hardware", tiempo: "", grupo: "fisico" },
  { codigo: "traslado_corresponsal", label: "Traslado de corresponsales", tiempo: "", grupo: "fisico" },
  { codigo: "danos_fisicos", label: "Daños físicos", tiempo: "", grupo: "fisico" },
  { codigo: "mantenimiento_preventivo", label: "Mantenimiento preventivo de equipos", tiempo: "", grupo: "fisico" },
  { codigo: "impresoras_pda", label: "Soporte PDA / impresoras", tiempo: "", grupo: "fisico" },
  { codigo: "otro_fisico", label: "Otro problema con equipos o instalaciones", tiempo: "", grupo: "fisico" },

  // Infraestructura
  { codigo: "internet_vpn", label: "Problema falla de internet / VPN", tiempo: "1 hora", grupo: "infraestructura" },
  { codigo: "problemas_red", label: "Problemas de red", tiempo: "", grupo: "infraestructura" },
  { codigo: "problemas_comunicacion", label: "Problemas de comunicación", tiempo: "", grupo: "infraestructura" },
  { codigo: "soporte_telecomunicaciones", label: "Soporte de telecomunicaciones", tiempo: "", grupo: "infraestructura" },
  { codigo: "energia", label: "Energía", tiempo: "", grupo: "infraestructura" },
  { codigo: "baterias", label: "Baterías", tiempo: "", grupo: "infraestructura" },
  { codigo: "mto_radios_cctv", label: "Mantenimiento de radios y sistema CCTV", tiempo: "", grupo: "infraestructura" },
  { codigo: "entrega_videos_cctv", label: "Entrega de videos CCTV", tiempo: "", grupo: "infraestructura" },
  { codigo: "revision_grabacion", label: "Revisión de grabación", tiempo: "", grupo: "infraestructura" },
  { codigo: "otro_infraestructura", label: "Otro problema de infraestructura", tiempo: "", grupo: "infraestructura" },
];

// Busca el texto visible a partir del código: "energia" -> "Energía"
export function getCategoriaLabel(codigo?: string): string {
  return CATEGORIAS.find((c) => c.codigo === codigo)?.label ?? "Sin tipo";
}

// Grupo al que pertenece un tipo: "energia" -> "infraestructura"
export function getGrupoDeCategoria(codigo?: string): GrupoProblema | null {
  return CATEGORIAS.find((c) => c.codigo === codigo)?.grupo ?? null;
}

// ¿Este texto es un grupo válido? (el grupo llega como texto desde Inicio)
export function esGrupo(valor?: string): valor is GrupoProblema {
  return GRUPOS.some((g) => g.id === valor);
}