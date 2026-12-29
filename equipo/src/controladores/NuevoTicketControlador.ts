import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TicketsServicio, type Sucursal } from "../servicios/TicketsServicio";
import { FotosServicio, type FotoLocal } from "../servicios/FotosServicio";
import { MAX_FOTOS } from "../config";
import type { Ticket } from "../modelos/Ticket";

/** Los datos del formulario "Nuevo ticket" (los mismos campos que el formulario del panel) */
export interface FormularioTicket {
  codigo: string;
  solicitante: string;
  cedula: string;
  telefono: string;
  categoria: string;
  descripcion: string;
}

const VACIO: FormularioTicket = { codigo: "", solicitante: "", cedula: "", telefono: "", categoria: "", descripcion: "" };

/** Revisa el formulario antes de enviarlo. Devuelve un error por campo (vacío = todo bien). */
export function validarTicket(f: FormularioTicket, punto: string): Partial<Record<keyof FormularioTicket, string>> {
  const errores: Partial<Record<keyof FormularioTicket, string>> = {};
  if (!f.codigo.trim()) errores.codigo = "Escribe el código del punto.";
  else if (!punto) errores.codigo = "No existe un punto de venta con ese código.";
  if (f.solicitante.trim().length < 3) errores.solicitante = "Escribe el nombre de quien reporta.";
  if (!/^\d{6,10}$/.test(f.cedula.trim())) errores.cedula = "La cédula debe tener entre 6 y 10 números.";
  if (f.telefono.trim() && !/^\d{6,20}$/.test(f.telefono.trim())) errores.telefono = "El teléfono debe tener entre 6 y 20 números.";
  if (!f.categoria) errores.categoria = "Elige el tipo de problema.";
  if (!f.descripcion.trim()) errores.descripcion = "Describe el problema.";
  return errores;
}

/**
 * Controla "Nuevo ticket" en la app del técnico, igual que en el panel:
 * se escribe el código de la sucursal y el nombre del punto se llena solo.
 * El ticket queda a nombre del punto, asignado al técnico y En proceso.
 */
export function useNuevoTicket(alCrear: (ticket: Ticket) => void) {
  const tickets = useMemo(() => new TicketsServicio(), []);
  const fotosServicio = useMemo(() => new FotosServicio(), []);
  const [form, setForm] = useState<FormularioTicket>(VACIO);
  const [punto, setPunto] = useState(""); // nombre del punto (se llena solo con el código)
  const [sugerencias, setSugerencias] = useState<Sucursal[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [fotos, setFotos] = useState<FotoLocal[]>([]);
  const [errores, setErrores] = useState<Partial<Record<keyof FormularioTicket, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const busqueda = useRef(0);

  // Buscar el punto mientras escribe el código (espera medio segundo a que deje de escribir)
  useEffect(() => {
    const codigo = form.codigo.trim();
    if (!codigo) {
      setPunto("");
      setSugerencias([]);
      return;
    }
    const numero = ++busqueda.current;
    const reloj = setTimeout(async () => {
      setBuscando(true);
      try {
        const lista = await tickets.buscarSucursales(codigo);
        if (numero !== busqueda.current) return; // llegó tarde: ya escribió otra cosa
        const exacto = lista.find((s) => s.documento === codigo);
        setPunto(exacto?.nombre ?? "");
        setSugerencias(exacto ? [] : lista);
      } catch {
        if (numero === busqueda.current) setSugerencias([]);
      } finally {
        if (numero === busqueda.current) setBuscando(false);
      }
    }, 500);
    return () => clearTimeout(reloj);
  }, [form.codigo, tickets]);

  const cambiar = useCallback((campo: keyof FormularioTicket, valor: string) => {
    setForm((f) => ({ ...f, [campo]: valor }));
    setErrores((e) => ({ ...e, [campo]: undefined }));
  }, []);

  const elegirSucursal = useCallback((s: Sucursal) => {
    setForm((f) => ({ ...f, codigo: s.documento }));
    setPunto(s.nombre);
    setSugerencias([]);
    setErrores((e) => ({ ...e, codigo: undefined }));
  }, []);

  const agregarFotos = useCallback(
    async (desdeCamara: boolean) => {
      setError(null);
      try {
        const nuevas = await fotosServicio.elegir(desdeCamara, MAX_FOTOS - fotos.length);
        setFotos((f) => [...f, ...nuevas].slice(0, MAX_FOTOS));
      } catch (err) {
        setError((err as Error).message);
      }
    },
    [fotosServicio, fotos.length]
  );

  const quitarFoto = useCallback((uri: string) => setFotos((f) => f.filter((x) => x.uri !== uri)), []);

  const crear = useCallback(async () => {
    const encontrados = validarTicket(form, punto);
    setErrores(encontrados);
    if (Object.keys(encontrados).length > 0) return;
    setEnviando(true);
    setError(null);
    try {
      const imagenes = fotos.length > 0 ? await fotosServicio.subir(fotos) : [];
      const ticket = await tickets.crear({
        documento: form.codigo,
        punto_venta: punto,
        reportante_nombre: form.solicitante,
        reportante_cedula: form.cedula,
        telefono: form.telefono,
        categoria: form.categoria,
        descripcion: form.descripcion,
        imagenes,
      });
      alCrear(ticket);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }, [form, punto, fotos, fotosServicio, tickets, alCrear]);

  return {
    form,
    punto,
    sugerencias,
    buscando,
    fotos,
    errores,
    error,
    enviando,
    cambiar,
    elegirSucursal,
    agregarFotos,
    quitarFoto,
    crear,
    maxFotos: MAX_FOTOS,
  };
}
