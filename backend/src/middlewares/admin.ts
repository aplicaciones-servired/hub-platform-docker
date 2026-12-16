import { Request, Response, NextFunction } from "express";

export const FULL_ACCESS_DOCUMENTOS = new Set(["1001060235"]);

export function isAdminRole(rol: string | undefined): boolean {
  return rol === "admin" || rol === "tecnico";
}

/**
 * Administrador real o desarrollador autorizado con acceso total al aplicativo (ej. 1001060235).
 */
export function hasFullAccess(
  user: { rol?: string; documento?: string } | undefined | null
): boolean {
  if (!user) return false;
  if (user.rol === "admin") return true;
  return (
    user.rol === "desarrollador" &&
    !!user.documento &&
    FULL_ACCESS_DOCUMENTOS.has(user.documento.trim())
  );
}

export function adminOnly(req: Request, res: Response, next: NextFunction): void {
  if (!req.user || (!isAdminRole(req.user.rol) && !hasFullAccess(req.user))) {
    res.status(403).json({ error: "Acceso denegado. Se requiere rol admin o técnico." });
    return;
  }

  next();
}

/** Admin, técnico o desarrollador (el equipo de soporte). El punto no entra. */
export function equipoOnly(req: Request, res: Response, next: NextFunction): void {
  const rol = req.user?.rol;
  if (!rol || (!isAdminRole(rol) && rol !== "desarrollador")) {
    res.status(403).json({ error: "Acceso denegado." });
    return;
  }

  next();
}

/** Solo el administrador (el técnico no entra). Ej: gestión de usuarios. */
export function soloAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!hasFullAccess(req.user)) {
    res.status(403).json({ error: "Acceso denegado. Solo el administrador puede hacer esto." });
    return;
  }

  next();
}
