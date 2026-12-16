export interface AuthUser {
  id: string;
  documento: string;
  nombre: string;
  rol: "user" | "asesor" | "admin" | "tecnico" | "desarrollador";
  /** Permisos de administrador por documento (ADMIN_EXTRA_DOCUMENTOS), además de su rol */
  permisosAdmin?: boolean;
}

export interface LoginInput {
  documento: string;
  contrasena: string;
}

export interface RegisterInput {
  documento: string;
  nombre: string;
  contrasena: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}
