// Quién atiende un ticket, para los Excel y el PDF (columna "TI / Desarrollo").
// En TI es el técnico. En Desarrollo es el NOMBRE del desarrollador que tomó el caso, marcado
// "(Desarrollo)", para poder contar cuántos tickets resolvió cada desarrollador.

interface DatosResponsable {
  area?: string | null;
  en_area_desarrollo?: boolean | null;
  atendido_por_nombre?: string | null;
  resuelto_por?: string | null;
  agente?: string | null;
}

export const MARCA_DESARROLLO = " (Desarrollo)";
export const DESARROLLO_SIN_TOMAR = "Área de Desarrollo (sin tomar)";
const PREFIJO_CIERRE_DEV = "Área de Desarrollo: ";

/** "Juan Pérez (Desarrollo)", "Área de Desarrollo (sin tomar)", el técnico, o "Sin asignar" */
export function responsableDe(inc: DatosResponsable): string {
  const esDev = inc.area === "Desarrollo" || !!inc.en_area_desarrollo;
  if (!esDev) return inc.agente || "Sin asignar";
  const nombre =
    inc.atendido_por_nombre ||
    (inc.resuelto_por?.startsWith(PREFIJO_CIERRE_DEV) ? inc.resuelto_por.slice(PREFIJO_CIERRE_DEV.length) : null);
  return nombre ? `${nombre}${MARCA_DESARROLLO}` : DESARROLLO_SIN_TOMAR;
}

/** ¿Este responsable es del Área de Desarrollo? */
export function esDeDesarrollo(responsable: string): boolean {
  return responsable.endsWith(MARCA_DESARROLLO) || responsable === DESARROLLO_SIN_TOMAR;
}

/** "Área de Desarrollo: Juan" → "Juan (Desarrollo)"; un técnico queda igual */
export function resueltoPorLegible(resueltoPor?: string | null): string {
  if (!resueltoPor) return "";
  return resueltoPor.startsWith(PREFIJO_CIERRE_DEV)
    ? `${resueltoPor.slice(PREFIJO_CIERRE_DEV.length)}${MARCA_DESARROLLO}`
    : resueltoPor;
}
