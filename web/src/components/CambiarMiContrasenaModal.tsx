"use client";

import { useState } from "react";
import { api, setCsrfToken } from "@/lib/api";
import { KeyRound } from "lucide-react";

interface CambiarMiContrasenaModalProps {
  onClose: () => void;
}

const inputClase =
  "w-full h-11 px-3.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-[#F9FAFB] dark:bg-gray-800 text-sm font-inter text-gray-800 dark:text-gray-100 outline-none focus:border-[var(--brand)]";
const labelClase = "block text-xs font-semibold text-gray-700 dark:text-gray-300 font-inter mb-1.5";

/**
 * Cambiar MI contraseña (admin, técnico y desarrollador; cada uno solo la suya).
 * Pide la contraseña actual; si no la recuerda, un administrador se la restablece en Gestión de Usuarios.
 */
export default function CambiarMiContrasenaModal({ onClose }: CambiarMiContrasenaModalProps) {
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [listo, setListo] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (nueva.length < 8) {
      setError("La contraseña nueva debe tener mínimo 8 caracteres");
      return;
    }
    if (nueva !== confirmar) {
      setError("La contraseña nueva y la confirmación no coinciden");
      return;
    }
    if (nueva === actual) {
      setError("La contraseña nueva debe ser diferente a la actual");
      return;
    }

    setSaving(true);
    try {
      const res = await api.patch<{ csrfToken?: string }>("/auth/password", {
        contrasenaActual: actual,
        contrasenaNueva: nueva,
      });
      if (res?.csrfToken) setCsrfToken(res.csrfToken);
      setListo(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cambiar la contraseña");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div onClick={onClose} className="fixed inset-0 bg-[rgba(0,0,0,0.4)] flex items-center justify-center z-[100]">
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Cambiar mi contraseña"
        className="bg-white dark:bg-gray-900 rounded-2xl p-7 w-[380px] shadow-[0_20px_60px_rgba(0,0,0,0.15)] dark:shadow-gray-900/30"
      >
        <div className="flex items-center gap-2.5 mb-1.5">
          <KeyRound size={20} color="#25207E" strokeWidth={2.5} />
          <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100 font-inter">Cambiar mi contraseña</h2>
        </div>

        {listo ? (
          <>
            <p className="text-[13px] text-gray-600 dark:text-gray-300 font-inter mb-6">
              Tu contraseña se cambió. Las demás sesiones abiertas con tu cuenta se cerraron; esta sigue abierta.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-[18px] rounded-lg border-none font-inter text-[13px] font-semibold text-white bg-[#25207E] cursor-pointer"
              >
                Listo
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-[13px] text-gray-500 dark:text-gray-400 font-inter mb-6">
              Escribe tu contraseña actual y la nueva (mínimo 8 caracteres). Si no recuerdas la actual, pídele a un
              administrador que te la restablezca.
            </p>

            {error && (
              <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-md px-3 py-2 mb-4 text-[13px] text-red-600 dark:text-red-400 font-inter">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit}>
              <div className="mb-4">
                <label className={labelClase}>Contraseña actual</label>
                <input
                  type="password"
                  value={actual}
                  onChange={(e) => setActual(e.target.value)}
                  className={inputClase}
                  autoComplete="current-password"
                  required
                />
              </div>
              <div className="mb-4">
                <label className={labelClase}>Contraseña nueva</label>
                <input
                  type="password"
                  value={nueva}
                  onChange={(e) => setNueva(e.target.value)}
                  className={inputClase}
                  placeholder="Mínimo 8 caracteres"
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </div>
              <div className="mb-5">
                <label className={labelClase}>Confirmar contraseña nueva</label>
                <input
                  type="password"
                  value={confirmar}
                  onChange={(e) => setConfirmar(e.target.value)}
                  className={inputClase}
                  placeholder="Repite la contraseña nueva"
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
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
                  className="h-10 px-[18px] rounded-lg border-none font-inter text-[13px] font-semibold text-white bg-[#25207E] disabled:bg-[#25207E]/70 disabled:cursor-not-allowed cursor-pointer"
                >
                  {saving ? "Guardando..." : "Cambiar"}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
