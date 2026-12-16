"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { hasFullAccess } from "@/lib/utils";
import Sidebar, { SOLO_ADMIN } from "@/components/Sidebar";
import Topbar from "@/components/Topbar";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, initializing, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  // El desarrollador solo puede estar en sus tickets ("Tickets de Desarrollo"), salvo usuarios con acceso total
  const esSoloDesarrollador = user?.rol === "desarrollador" && !hasFullAccess(user);
  const desarrolladorFuera = esSoloDesarrollador && pathname !== "/dashboard/tickets";
  // El técnico no entra a Analítica ni a Gestión de Usuarios: vuelve al Panel de control
  const tecnicoFuera = user?.rol === "tecnico" && SOLO_ADMIN.some((ruta) => pathname.startsWith(ruta));

  useEffect(() => {
    if (!initializing && !user) {
      router.push("/login");
    }
  }, [user, initializing, router]);

  useEffect(() => {
    if (!esSoloDesarrollador) return;
    const enSusTickets =
      pathname === "/dashboard/tickets" &&
      new URLSearchParams(window.location.search).get("view") === "technicians";
    if (!enSusTickets) router.replace("/dashboard/tickets?view=technicians");
  }, [esSoloDesarrollador, pathname, router]);

  useEffect(() => {
    if (tecnicoFuera) router.replace("/dashboard");
  }, [tecnicoFuera, router]);

  // Mientras lo redirige, solo se ve el circulito de carga (no el Panel de Control)
  if (initializing || !user || desarrolladorFuera || tecnicoFuera) {
    return (
      <div className="min-h-screen bg-[#F8F8FC] dark:bg-gray-950 flex items-center justify-center">
        <div className="w-6 h-6 border-[3px] border-gray-200 dark:border-gray-700 border-t-[#25207E] rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen">
      <Sidebar onLogout={logout} />
      <div className="flex-1 flex flex-col ml-[var(--sidebar-width)]">
        <Topbar userName={user.nombre} userRol={user.rol} userDocumento={user.documento} />
        <main className="flex-1 pt-[72px]">{children}</main>
      </div>
    </div>
  );
}
