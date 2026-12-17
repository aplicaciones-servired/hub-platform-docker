import { API_URL } from "../config";
import { AlmacenSeguro } from "./AlmacenSeguro";

const CLAVE_TOKEN = "hub_tecnicos_token";
const TIEMPO_MAXIMO_MS = 15000;

/** Error de la API con su código HTTP, para que las pantallas decidan qué mostrar */
export class ErrorApi extends Error {
  constructor(
    mensaje: string,
    public readonly estado: number
  ) {
    super(mensaje);
    this.name = "ErrorApi";
  }
}

/**
 * Cliente de la API de la plataforma de soporte.
 * - Inicia sesión con scope "admin" (el del equipo: admin, técnico, desarrollador) y cliente "mobile":
 *   la API devuelve el token en el cuerpo y la app lo manda como "Authorization: Bearer".
 * - Si el token vence (401), intenta renovarlo una vez con /auth/refresh y repite la petición.
 * - Guarda el token CSRF que devuelve la API y lo manda en las peticiones que cambian datos.
 */
export class ApiCliente {
  private static instancia: ApiCliente | null = null;

  private token: string | null = null;
  private csrf: string | null = null;
  private renovando: Promise<boolean> | null = null;
  private alCerrarSesion: (() => void) | null = null;

  static get(): ApiCliente {
    if (!this.instancia) this.instancia = new ApiCliente();
    return this.instancia;
  }

  get urlBase(): string {
    return API_URL;
  }

  /** La pantalla principal se registra aquí para volver al login si la sesión vence */
  cuandoSeCierreLaSesion(accion: () => void): void {
    this.alCerrarSesion = accion;
  }

  async cargarToken(): Promise<string | null> {
    this.token = await AlmacenSeguro.leer(CLAVE_TOKEN);
    return this.token;
  }

  async guardarToken(token: string): Promise<void> {
    this.token = token;
    await AlmacenSeguro.guardar(CLAVE_TOKEN, token);
  }

  async borrarToken(): Promise<void> {
    this.token = null;
    this.csrf = null;
    await AlmacenSeguro.borrar(CLAVE_TOKEN);
  }

  /** Cabeceras comunes (también las usa la carga de fotos) */
  cabeceras(extra: Record<string, string> = {}): Record<string, string> {
    return {
      "X-Auth-Scope": "admin",
      "X-Auth-Client": "mobile",
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      ...extra,
    };
  }

  get<T>(ruta: string): Promise<T> {
    return this.pedir<T>(ruta, { method: "GET" });
  }
  post<T>(ruta: string, cuerpo?: unknown): Promise<T> {
    return this.pedir<T>(ruta, { method: "POST", body: JSON.stringify(cuerpo ?? {}) });
  }
  patch<T>(ruta: string, cuerpo?: unknown): Promise<T> {
    return this.pedir<T>(ruta, { method: "PATCH", body: JSON.stringify(cuerpo ?? {}) });
  }
  /** Envía un archivo (FormData) */
  subir<T>(ruta: string, formulario: FormData): Promise<T> {
    return this.pedir<T>(ruta, { method: "POST", body: formulario });
  }

  private async pedir<T>(ruta: string, opciones: RequestInit, reintento = false): Promise<T> {
    if (!API_URL) {
      throw new ErrorApi("Falta configurar EXPO_PUBLIC_API_URL (la dirección de la API).", 0);
    }
    const esFormulario = opciones.body instanceof FormData;
    const cambiaDatos = opciones.method !== "GET";
    const cabeceras = this.cabeceras({
      ...(esFormulario ? {} : { "Content-Type": "application/json" }),
      ...(cambiaDatos && this.csrf ? { "X-CSRF-Token": this.csrf } : {}),
    });

    const control = new AbortController();
    const temporizador = setTimeout(() => control.abort(), TIEMPO_MAXIMO_MS);
    let respuesta: Response;
    try {
      respuesta = await fetch(`${API_URL}${ruta}`, {
        ...opciones,
        headers: cabeceras,
        credentials: "include",
        signal: control.signal,
      });
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        throw new ErrorApi("La solicitud tardó demasiado. Intenta de nuevo.", 0);
      }
      throw new ErrorApi("No se pudo conectar con el servidor. Revisa tu conexión a internet.", 0);
    } finally {
      clearTimeout(temporizador);
    }

    const esLogin = ruta.startsWith("/auth/login");
    if (respuesta.status === 401 && !esLogin && !reintento) {
      if (await this.renovarSesion()) return this.pedir<T>(ruta, opciones, true);
      await this.borrarToken();
      this.alCerrarSesion?.();
      throw new ErrorApi("Tu sesión venció. Vuelve a iniciar sesión.", 401);
    }

    let datos: unknown = null;
    try {
      datos = await respuesta.json();
    } catch {
      /* respuesta sin cuerpo */
    }

    if (datos && typeof datos === "object" && "csrfToken" in datos) {
      const nuevo = (datos as { csrfToken?: unknown }).csrfToken;
      if (typeof nuevo === "string") this.csrf = nuevo;
    }

    if (!respuesta.ok) {
      const mensaje =
        datos && typeof datos === "object" && "error" in datos && typeof (datos as { error: unknown }).error === "string"
          ? (datos as { error: string }).error
          : `Error del servidor (${respuesta.status})`;
      throw new ErrorApi(mensaje, respuesta.status);
    }
    return datos as T;
  }

  /** Pide un token nuevo con el refresh token (cookie). Si ya hay una renovación en curso, la espera. */
  private renovarSesion(): Promise<boolean> {
    if (this.renovando) return this.renovando;
    this.renovando = (async () => {
      try {
        const r = await fetch(`${API_URL}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: {
            "X-Auth-Scope": "admin",
            "X-Auth-Client": "mobile",
            ...(this.csrf ? { "X-CSRF-Token": this.csrf } : {}),
          },
        });
        if (!r.ok) return false;
        const cuerpo = (await r.json().catch(() => ({}))) as { token?: string; csrfToken?: string };
        if (typeof cuerpo.csrfToken === "string") this.csrf = cuerpo.csrfToken;
        if (!cuerpo.token) return false;
        await this.guardarToken(cuerpo.token);
        return true;
      } catch {
        return false;
      } finally {
        this.renovando = null;
      }
    })();
    return this.renovando;
  }
}
