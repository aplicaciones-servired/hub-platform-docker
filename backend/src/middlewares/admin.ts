import { Request, Response, NextFunction } from "express";
import { puedeComoAdmin, puedeComoAdminOTecnico } from "../lib/permisos";

export function isAdminRole(rol: string | undefined): boolean {
  return rol === "admin" || rol === "tecnico";
}

export function adminOnly(req: Request, res: Response, next: NextFunction): void {
  if (!puedeComoAdminOTecnico(req.user)) {
    res.status(403).json({ error: "Acceso denegado. Se requiere rol admin o técnico." });
    return;
  }

  next();
}

/** Admin, técnico o desarrollador (el equipo de soporte). El punto no entra. */
export function equipoOnly(req: Request, res: Response, next: NextFunction): void {
  const rol = req.user?.rol;
  if (!rol || (!puedeComoAdminOTecnico(req.user) && rol !== "desarrollador")) {
    res.status(403).json({ error: "Acceso denegado." });
    return;
  }

  next();
}

/** Solo el administrador (el técnico no entra). Ej: gestión de usuarios. */
export function soloAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!puedeComoAdmin(req.user)) {
    res.status(403).json({ error: "Acceso denegado. Solo el administrador puede hacer esto." });
    return;
  }

  next();
}
