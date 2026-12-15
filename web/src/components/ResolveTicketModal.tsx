"use client";

import { useRef, useState } from "react";
import { CheckCircle, Camera, X } from "lucide-react";
import { api } from "@/lib/api";

interface ResolveTicketModalProps {
  ticketId: string;
  ticketLabel: string;
  onClose: () => void;
  onResolved: (ticketId: string, solucion: string) => void;
  desdeDesarrollo?: boolean;
  solucionInicial?: string;
}

const MAX_FOTOS = 3;
const MAX_MB = 5; // la API no acepta fotos de más de 5 MB

export default function ResolveTicketModal({ ticketId, ticketLabel, onClose, onResolved, desdeDesarrollo, solucionInicial = "" }: ResolveTicketModalProps) {
  // Ticket reabierto: arranca con la solución anterior para editarla sobre el mismo texto
  const [solucion, setSolucion] = useState(solucionInicial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // Fotos de la solución: solo se muestra el nombre del archivo (en el seguimiento se ve la foto)
  const [fotos, setFotos] = useState<File[]>([]);
  const inputFotos = useRef<HTMLInputElement>(null);

  const agregarFotos = (lista: FileList | null) => {
    const nuevas = Array.from(lista ?? []).filter((f) => f.type.startsWith("image/"));
    const livianas = nuevas.filter((f) => f.size <= MAX_MB * 1024 * 1024);
    if (livianas.length < nuevas.length) setError(`La foto pesa más de ${MAX_MB} MB. Adjunta una más liviana.`);
    setFotos((actuales) => {
      const todas = [...actuales, ...livianas];
      if (todas.length > MAX_FOTOS) setError(`Máximo ${MAX_FOTOS} fotos en la solución`);
      return todas.slice(0, MAX_FOTOS);
    });
    if (inputFotos.current) inputFotos.current.value = ""; // permite volver a elegir la misma foto
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!solucion.trim()) {
      setError("La descripción de la solución es requerida");
      return;
    }

    setSaving(true);
    setError("");

    try {
      // Primero se suben las fotos; al ticket solo se le mandan sus llaves
      const llaves: string[] = [];
      for (const foto of fotos) {
        const formData = new FormData();
        formData.append("file", foto);
        try {
          const data = await api.upload<{ key: string }>("/upload/incidente", formData);
          if (data.key) llaves.push(data.key);
        } catch {
          throw new Error("No se pudo subir la foto. Intenta de nuevo, o quítala y cierra el ticket solo con el texto.");
        }
      }

      if (desdeDesarrollo) {
        // El Área de Desarrollo resuelve por su propia ruta
        await api.post(`/incidents/${ticketId}/resolver-desarrollo`, { solucion: solucion.trim(), solucion_imagenes: llaves });
      } else {
        await api.patch(`/incidents/${ticketId}`, {
          estado: "resuelto",
          solucion: solucion.trim(),
          solucion_imagenes: llaves,
        });
      }

      onResolved(ticketId, solucion.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cerrar el ticket");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-[rgba(0,0,0,0.4)] flex items-center justify-center z-[100]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-gray-900 rounded-2xl p-7 w-[420px] shadow-[0_20px_60px_rgba(0,0,0,0.15)] dark:shadow-gray-900/30"
      >
        <div className="flex items-center gap-2.5 mb-1.5">
          <CheckCircle size={22} color="#22C55E" strokeWidth={2.5} />
          <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100 font-inter">
            Cerrar Ticket
          </h2>
        </div>
        <p className="text-[13px] text-gray-500 dark:text-gray-400 font-inter mb-6">
          Ticket: <strong>{ticketLabel}</strong>
        </p>
        {solucionInicial && (
          <p className="text-[12px] text-amber-700 dark:text-amber-400 font-inter -mt-4 mb-4">
            Este ticket se reabrió: edita la solución anterior.
          </p>
        )}

        {error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-md px-3 py-2 mb-4 text-[13px] text-red-600 dark:text-red-400 font-inter">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 font-inter mb-1.5">
              ¿Cómo se resolvió?
            </label>
            <textarea
              value={solucion}
              onChange={(e) => setSolucion(e.target.value)}
              className="w-full h-24 px-3.5 py-2.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-[#F9FAFB] dark:bg-gray-800 text-sm font-inter text-gray-800 dark:text-gray-100 outline-none focus:border-[var(--brand)] resize-none"
              placeholder="Describe los pasos o la solución aplicada..."
              required
            />

            {/* Adjuntar foto: botón pequeño con cámara; abajo solo los nombres de las fotos */}
            <input
              ref={inputFotos}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={(e) => agregarFotos(e.target.files)}
            />
            <div className="flex items-center flex-wrap gap-2 mt-2">
              <button
                type="button"
                onClick={() => inputFotos.current?.click()}
                disabled={fotos.length >= MAX_FOTOS || saving}
                title="Adjuntar foto"
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-[12px] font-medium font-inter text-gray-600 dark:text-gray-300 hover:border-[var(--brand)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Camera size={15} />
                Adjuntar foto
              </button>
              {fotos.map((foto, i) => (
                <span
                  key={`${foto.name}-${i}`}
                  className="inline-flex items-center gap-1 max-w-[220px] h-7 pl-2 pr-1 rounded-md bg-gray-100 dark:bg-gray-800 text-[12px] font-inter text-gray-700 dark:text-gray-300"
                >
                  <span className="truncate" title={foto.name}>{foto.name}</span>
                  <button
                    type="button"
                    onClick={() => setFotos((actuales) => actuales.filter((_, k) => k !== i))}
                    disabled={saving}
                    title="Quitar foto"
                    aria-label={`Quitar ${foto.name}`}
                    className="p-0.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-[18px] rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 cursor-pointer text-[13px] font-medium font-inter text-gray-700 dark:text-gray-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-[18px] rounded-lg border-none font-inter text-[13px] font-semibold text-white bg-green-500 disabled:bg-green-500/70 disabled:cursor-not-allowed cursor-pointer"
            >
              {saving ? "Cerrando..." : "Cerrar Ticket"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
