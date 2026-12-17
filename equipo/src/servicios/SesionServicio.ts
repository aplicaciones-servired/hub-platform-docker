import { ApiCliente, ErrorApi } from "./ApiCliente";
import { AlmacenSeguro } from "./AlmacenSeguro";
import { Usuario, type DatosUsuario } from "../modelos/Usuario";

const CLAVE_USUARIO = "hub_tecnicos_usuario";

/** Iniciar y cerrar sesión, y cambiar la contraseña propia */
export class SesionServicio {
  constructor(private readonly api: ApiCliente = ApiCliente.get()) {}

  /** Inicia sesión. Solo deja entrar a técnicos: esta app no es para otros roles. */
  async iniciar(documento: string, contrasena: string): Promise<Usuario> {
    const r = await this.api.post<{ user: DatosUsuario; token?: string }>("/auth/login", {
      documento: documento.trim(),
      contrasena,
      scope: "admin",
    });
    const usuario = Usuario.desde(r.user);
    if (!usuario.esTecnico) {
      throw new ErrorApi("Esta app es solo para técnicos. Usa el dashboard web.", 403);
    }
    if (!r.token) throw new ErrorApi("La API no devolvió el token de la sesión.", 500);
    await this.api.guardarToken(r.token);
    await AlmacenSeguro.guardar(CLAVE_USUARIO, JSON.stringify(usuario.aDatos()));
    return usuario;
  }

  /** Recupera la sesión guardada y la confirma con la API (/auth/me) */
  async recuperar(): Promise<Usuario | null> {
    const token = await this.api.cargarToken();
    if (!token) return null;
    try {
      const datos = await this.api.get<DatosUsuario>("/auth/me");
      const usuario = Usuario.desde(datos);
      return usuario.esTecnico ? usuario : null;
    } catch (err) {
      // Sin conexión: se deja entrar con los datos guardados; las pantallas mostrarán el error de red
      if (err instanceof ErrorApi && err.estado === 0) {
        const guardado = await AlmacenSeguro.leer(CLAVE_USUARIO);
        return guardado ? Usuario.desde(JSON.parse(guardado) as DatosUsuario) : null;
      }
      return null;
    }
  }

  async cerrar(): Promise<void> {
    try {
      await this.api.post("/auth/logout");
    } catch {
      /* aunque falle la red, la sesión se cierra en el celular */
    }
    await this.api.borrarToken();
    await AlmacenSeguro.borrar(CLAVE_USUARIO);
  }

  /** Cambiar MI contraseña (la API pide la actual) */
  async cambiarContrasena(actual: string, nueva: string): Promise<void> {
    const r = await this.api.patch<{ token?: string }>("/auth/password", {
      contrasenaActual: actual,
      contrasenaNueva: nueva,
    });
    // La API cierra las demás sesiones y le da un token nuevo a esta
    if (r.token) await this.api.guardarToken(r.token);
  }
}
