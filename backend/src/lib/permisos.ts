import { env } from "../config/env";

/**
 * Permisos de administrador por documento (variable de entorno ADMIN_EXTRA_DOCUMENTOS).
 * Sirve para que una persona tenga lo del administrador SIN cambiarle el rol:
 * por ejemplo, un desarrollador que además administra. Conserva todo lo de su rol.
 */
export function tienePermisosAdmin(documento: string | undefined | null): boolean {
  if (!documento) return false;
  return env.ADMIN_EXTRA_DOCUMENTOS.includes(documento.trim());
}

type UsuarioConRol = { rol?: string; documento?: string; permisosAdmin?: boolean } | undefined | null;

/** ¿Puede hacer lo que hace el administrador? (rol admin, o documento con permisos de admin) */
export function puedeComoAdmin(user: UsuarioConRol): boolean {
  if (!user) return false;
  return user.rol === "admin" || user.permisosAdmin === true || tienePermisosAdmin(user.documento);
}

/** ¿Puede hacer lo que hacen el administrador y el técnico? (gestión de tickets) */
export function puedeComoAdminOTecnico(user: UsuarioConRol): boolean {
  if (!user) return false;
  return user.rol === "tecnico" || puedeComoAdmin(user);
}
