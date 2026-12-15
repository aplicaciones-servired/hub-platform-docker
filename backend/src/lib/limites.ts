import type { Request } from "express";
import { extractToken, verifyToken } from "./jwt";

/**
 * A quién se le cuenta el límite de peticiones.
 * Con sesión: a la PERSONA (cada punto o técnico tiene su propio cupo).
 * Sin sesión: a la IP.
 *
 * Antes se contaba solo por IP: los puntos que salen a internet por la misma IP
 * (misma red, VPN o datos móviles del mismo operador) compartían el cupo y, con la app
 * actualizándose sola cada 15 s, a partir del 8º punto empezaban a recibir "Demasiadas solicitudes".
 */
export function claveDeLimite(req: Request): string {
  // Si authMiddleware ya corrió, el usuario está en req.user
  if (req.user?.userId) return `u:${req.user.userId}`;
  const token = extractToken(req);
  if (token) {
    try {
      const datos = verifyToken(token);
      if (datos?.userId) return `u:${datos.userId}`;
    } catch {
      // Token vencido o inválido: se cuenta por IP
    }
  }
  return `ip:${req.ip}`;
}
