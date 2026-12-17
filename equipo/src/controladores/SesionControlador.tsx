import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiCliente } from "../servicios/ApiCliente";
import { SesionServicio } from "../servicios/SesionServicio";
import type { Usuario } from "../modelos/Usuario";

interface EstadoSesion {
  usuario: Usuario | null;
  cargando: boolean;
  iniciar: (documento: string, contrasena: string) => Promise<void>;
  cerrar: () => Promise<void>;
}

const ContextoSesion = createContext<EstadoSesion | null>(null);

/** Controla la sesión del técnico en toda la app */
export function ProveedorSesion({ children }: { children: ReactNode }) {
  const servicio = useMemo(() => new SesionServicio(), []);
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    // Si la sesión vence en cualquier pantalla, se vuelve al login
    ApiCliente.get().cuandoSeCierreLaSesion(() => setUsuario(null));
    servicio
      .recuperar()
      .then(setUsuario)
      .finally(() => setCargando(false));
  }, [servicio]);

  const iniciar = useCallback(
    async (documento: string, contrasena: string) => {
      setUsuario(await servicio.iniciar(documento, contrasena));
    },
    [servicio]
  );

  const cerrar = useCallback(async () => {
    await servicio.cerrar();
    setUsuario(null);
  }, [servicio]);

  const valor = useMemo(() => ({ usuario, cargando, iniciar, cerrar }), [usuario, cargando, iniciar, cerrar]);
  return <ContextoSesion.Provider value={valor}>{children}</ContextoSesion.Provider>;
}

export function useSesion(): EstadoSesion {
  const ctx = useContext(ContextoSesion);
  if (!ctx) throw new Error("useSesion debe usarse dentro de ProveedorSesion");
  return ctx;
}

/** Para pantallas que solo existen con sesión iniciada */
export function useUsuario(): Usuario {
  const { usuario } = useSesion();
  if (!usuario) throw new Error("No hay sesión iniciada");
  return usuario;
}
