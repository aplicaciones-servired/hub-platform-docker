"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  LayoutDashboard,
  BarChart3,
  Users,
  Ticket,
  Monitor,
  Settings,
  MapPin,
  ClipboardList,
  LogOut,
} from "lucide-react";
import { COMPANY_LOGO, COMPANY_NAME } from "@/lib/brand";
import { useAuth } from "@/contexts/AuthContext";
import { hasFullAccess } from "@/lib/utils";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";

interface NavItem {
  icon: typeof LayoutDashboard;
  label: string;
  path: string;
}

const NAV_ITEMS: NavItem[] = [
  { icon: LayoutDashboard, label: "Panel de control", path: "/dashboard" },
  { icon: BarChart3, label: "Analítica", path: "/dashboard/analytics" },
  { icon: Users, label: "Gestión de Usuarios", path: "/dashboard/users" },
  { icon: Ticket, label: "Tickets", path: "/dashboard/tickets" },
  { icon: MapPin, label: "Seguimiento", path: "/dashboard/seguimiento" },
  { icon: Monitor, label: "Sistemas Externos", path: "/dashboard/external-systems" },
  { icon: Settings, label: "Configuración", path: "/dashboard/settings" },
];

export const SOLO_ADMIN = ["/dashboard/analytics", "/dashboard/users", "/dashboard/seguimiento"];
interface SidebarProps {
  onLogout: () => void;
}
  export default function Sidebar({ onLogout }: SidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const accesoTotal = hasFullAccess(user);
  // "Mis Tickets": el técnico lo ve además de todo lo demás;
  // el desarrollador SOLO ve "Mis Tickets", salvo usuarios con acceso total que ven todo + "Tickets de Desarrollo"
  const MIS_TICKETS: NavItem = {
    icon: ClipboardList,
    label: user?.rol === "desarrollador" ? "Tickets de Desarrollo" : "Mis Tickets",
    path: "/dashboard/tickets?view=technicians",
  };
  const navItems =
    user?.rol === "desarrollador" && !accesoTotal
      ? [MIS_TICKETS]
      : user?.rol === "desarrollador" && accesoTotal
        ? [...NAV_ITEMS, MIS_TICKETS]
        : user?.rol === "tecnico"
          ? // El técnico no ve Analítica ni Gestión de Usuarios (solo el admin)
            [...NAV_ITEMS.filter((item) => !SOLO_ADMIN.includes(item.path)), MIS_TICKETS]
          : NAV_ITEMS;

  // Número al lado de "Mis Tickets": abiertos + pendientes + en proceso asignados al técnico
  const [misPendientes, setMisPendientes] = useState(0);
  useEffect(() => {
    if (user?.rol !== "tecnico" && user?.rol !== "desarrollador") return;
    const contar = () =>
      Promise.all([
        api.get<{ total: number }>("/incidents?assignedOnly=true&estado=abierto&limit=1"),
        api.get<{ total: number }>("/incidents?assignedOnly=true&estado=pendiente&limit=1"),
        api.get<{ total: number }>("/incidents?assignedOnly=true&estado=en_proceso&limit=1"),
      ])
        .then(([a, p, e]) => setMisPendientes((a.total || 0) + (p.total || 0) + (e.total || 0)))
        .catch(() => {});
    contar();
    const id = setInterval(contar, 60000);
    return () => clearInterval(id);
  }, [user?.rol, pathname, searchParams]);

  const initials = user?.nombre
    ? user.nombre
        .split(" ")
        .map((n: string) => n[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "??";
  const displayName = user?.nombre || "Usuario";

  return (
    <>
      <aside className="fixed top-0 left-0 bottom-0 w-[var(--sidebar-width)] bg-white dark:bg-[#0f172a] border-r border-gray-200 dark:border-gray-700 flex flex-col z-40">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-5 pb-6 gap-2.5">
          <div className="flex items-center gap-2.5">
            <Image
              src={COMPANY_LOGO}
              alt={`Logo ${COMPANY_NAME}`}
              width={82}
              height={24}
              className="w-auto h-[24px] shrink-0"
            />
            {(user?.rol !== "desarrollador" || accesoTotal) && (
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300 font-inter whitespace-nowrap">
              Admin Dashboard
            </span>
            )}
          </div>
        </div>

        <nav className="flex-1 flex flex-col px-3 gap-0.5">
          {navItems.map((item) => {
            const isTechnicianQueue = item.path.includes("?view=technicians");
            const isActive =
              isTechnicianQueue
                ? pathname === "/dashboard/tickets" && searchParams.get("view") === "technicians"
                : pathname === item.path && !(item.path === "/dashboard/tickets" && searchParams.has("view"));

            return (
              <Link
                key={item.label}
                href={item.path}
                className={`flex items-center h-12 rounded-lg px-3 gap-3 relative font-inter text-sm no-underline w-full transition-colors duration-150 ${
                  isActive ? "bg-[#EEEDF8] text-[var(--brand)] font-semibold" : "bg-transparent text-gray-500 font-normal"
                }`}
              >
                {isActive && (
                  <div className="absolute left-0 top-2 bottom-2 w-1 bg-[#25207E] rounded-r-md" />
                )}
                <item.icon
                  size={20}
                  color={isActive ? "var(--brand)" : "#9CA3AF"}
                  strokeWidth={isActive ? 2.5 : 2}
                />
                <span className="truncate">{item.label}</span>
                {item.path.includes("?view=technicians") && misPendientes > 0 && (
                  <span
                    className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-[#25207E] text-white text-[11px] font-semibold flex items-center justify-center"
                    aria-label={`${misPendientes} tickets pendientes o en proceso`}
                  >
                    {misPendientes > 99 ? "99+" : misPendientes}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-5 border-t border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="w-9 h-9 rounded-full bg-[#25207E] flex items-center justify-center text-white text-sm font-semibold font-inter">
              {initials}
            </div>
            <span className="text-[13px] font-medium text-gray-800 dark:text-gray-100 font-inter truncate">
              {displayName}
            </span>
          </div>
          <button
            onClick={onLogout}
            className="w-full h-9 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#1e293b] cursor-pointer text-[13px] font-medium font-inter text-red-600 dark:text-red-400 flex items-center justify-center gap-1.5"
          >
            <LogOut size={16} />
            Cerrar Sesión
          </button>
        </div>
      </aside>
    </>
  );
}
