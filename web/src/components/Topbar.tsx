"use client";

import { usePathname, useRouter } from "next/navigation";
import { Bell, HelpCircle, KeyRound, UserPlus } from "lucide-react";
import { useEffect, useState, useCallback } from "react";
import { api } from "@/lib/api";
import { logger } from "@/lib/logger";
import HelpModal from "./HelpModal";
import CambiarMiContrasenaModal from "./CambiarMiContrasenaModal";

interface TopbarProps {
  userName?: string;
  userRol?: string;
  permisosAdmin?: boolean;
}

export default function Topbar({ userName, userRol, permisosAdmin }: TopbarProps) {
  // El desarrollador con permisos de admin ve la barra del admin (notificaciones, crear usuario)
  const esDesarrollador = userRol === "desarrollador" && !permisosAdmin;
  // Admin, técnico y desarrollador pueden cambiar SU PROPIA contraseña (la de otros solo el admin, en Gestión de Usuarios)
  const puedeCambiarSuContrasena =
    userRol === "admin" || userRol === "tecnico" || userRol === "desarrollador" || permisosAdmin === true;
  const [showCambiarContrasena, setShowCambiarContrasena] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const isUsers = pathname === "/dashboard/users";
  const [unreadCount, setUnreadCount] = useState(0);
  const [showHelp, setShowHelp] = useState(false);

  const fetchUnread = useCallback(async () => {
    try {
      const data = await api.get<{ count: number }>("/incidents/unread-count");
      setUnreadCount(data.count);
    } catch (err) {
      logger.error("Error fetching unread count", { error: err });
    }
  }, []);

  useEffect(() => {
    if (esDesarrollador) return;
    fetchUnread();
    const interval = setInterval(fetchUnread, 30000);
    return () => clearInterval(interval);
  }, [fetchUnread, esDesarrollador]);

  const handleBellClick = useCallback(() => {
    setUnreadCount(0);
    router.push("/dashboard/tickets");
  }, [router]);

  return (
    <header className="fixed top-0 right-0 h-[72px] bg-white dark:bg-[#1e293b] border-b border-gray-200 dark:border-gray-700 flex items-center justify-end px-4 sm:px-6 z-30 left-[var(--sidebar-width)]">

      <div className="flex items-center gap-2 sm:gap-5">
        <div className="ml-auto flex items-center gap-3 sm:gap-5">
                    {!esDesarrollador && (
          <button
            onClick={handleBellClick}
            className="bg-none border-none cursor-pointer relative p-2 rounded-lg"
          >
            <Bell size={20} className="text-gray-500 dark:text-gray-400" strokeWidth={2} />
            {unreadCount > 0 && (
              <div className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full bg-red-500 flex items-center justify-center px-[4px]">
                <span className="text-[10px] font-bold text-white leading-none">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              </div>
            )}
          </button>
            )}

          {!esDesarrollador && (
          <button
            onClick={() => setShowHelp(true)}
            className="bg-none border-none cursor-pointer p-2 rounded-lg"
          >
            <HelpCircle size={20} className="text-gray-500 dark:text-gray-400" strokeWidth={2} />
          </button>
          )}

          {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}

          <div className="hidden sm:block w-px h-6 bg-gray-200" />

          <span className="hidden sm:inline text-[13px] font-semibold text-gray-700 dark:text-gray-200 font-inter">
            {esDesarrollador ? "Área de Desarrollo" : "User"} - {userName || "xxxxxx"}
          </span>

          {puedeCambiarSuContrasena && (
            <button
              onClick={() => setShowCambiarContrasena(true)}
              title="Cambiar mi contraseña"
              aria-label="Cambiar mi contraseña"
              className="bg-none border-none cursor-pointer p-2 rounded-lg"
            >
              <KeyRound size={20} className="text-gray-500 dark:text-gray-400" strokeWidth={2} />
            </button>
          )}

          {showCambiarContrasena && <CambiarMiContrasenaModal onClose={() => setShowCambiarContrasena(false)} />}

          {isUsers && (
            <button
              onClick={() => router.push("/dashboard/users?create=true")}
              className="flex items-center gap-2 h-10 px-4 bg-[#25207E] border-none rounded-lg cursor-pointer text-[13px] font-semibold font-inter text-white"
            >
              <UserPlus size={16} strokeWidth={2.5} />
              <span className="hidden sm:inline">Añadir Usuario</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
