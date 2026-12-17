/** Fecha corta en hora de Colombia, igual que el dashboard: "16 dic, 09:43 a. m." */
export function fechaCorta(fecha: Date): string {
  if (isNaN(fecha.getTime())) return "";
  return fecha.toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
