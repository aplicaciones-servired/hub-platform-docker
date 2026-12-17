/** Rol con el que la API identifica a cada persona */
export type Rol = "user" | "asesor" | "admin" | "tecnico" | "desarrollador";

export interface DatosUsuario {
  id: string;
  documento: string;
  nombre: string;
  rol: Rol;
}

/** Persona que inició sesión en la app */
export class Usuario {
  constructor(
    public readonly id: string,
    public readonly documento: string,
    public readonly nombre: string,
    public readonly rol: Rol
  ) {}

  static desde(datos: DatosUsuario): Usuario {
    return new Usuario(datos.id, datos.documento, datos.nombre, datos.rol);
  }

  /** Esta app es solo para técnicos */
  get esTecnico(): boolean {
    return this.rol === "tecnico";
  }

  get iniciales(): string {
    return this.nombre
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("");
  }

  aDatos(): DatosUsuario {
    return { id: this.id, documento: this.documento, nombre: this.nombre, rol: this.rol };
  }
}
