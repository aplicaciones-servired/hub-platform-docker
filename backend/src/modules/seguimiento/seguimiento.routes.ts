import { Router, type Request, type Response, type NextFunction } from "express";
import { authMiddleware } from "../../middlewares/auth";
import { equipoOnly, soloAdmin } from "../../middlewares/admin";
import { validate } from "../../middlewares/validate";
import {
  ubicacionesSchema,
  enviarDesplazamientoSchema,
  llegueSchema,
  idParamSchema,
  incidentIdParamSchema,
  rutaQuerySchema,
  iniciarVisitaSchema,
  sedeSchema,
  rumboSchema,
  moverPuntoSchema,
} from "./seguimiento.schema";
import { miJornada, iniciarJornada, terminarJornada, recibirUbicaciones, recibirRumbo } from "./seguimiento.controller";
import {
  enviarADesplazamiento,
  visitaDelTicket,
  misVisitas,
  iniciarVisita,
  llegueVisita,
  terminarVisita,
  cancelarVisita,
  iniciarRutaTicket,
} from "./visitas.controller";
import { tecnicosEnMapa, rutaDelDia } from "./mapa.controller";
import { verSede, guardarSede } from "./sede";
import { eventosSeguimiento } from "./eventos";
import { puntosEnMapa, buscarPuntos, moverPunto, quitarPunto } from "./puntos";

// Seguimiento de técnicos (TecniRuta). Todas las rutas piden sesión.
// Las del técnico revisan el rol dentro de cada función.
const router = Router();

/**
 * El panel elige su sesión con la cabecera "X-Auth-Scope: admin" (así usa la cookie admin_token).
 * El EventSource del navegador no deja enviar cabeceras, así que esta ruta acepta ?scope=admin.
 * Solo dice CUÁL cookie leer: la sesión igual tiene que ser válida y de administrador.
 */
function scopeDesdeLaDireccion(req: Request, _res: Response, next: NextFunction): void {
  if (req.query.scope === "admin" && !req.headers["x-auth-scope"]) req.headers["x-auth-scope"] = "admin";
  next();
}

// Tiempo real: el panel queda conectado y recibe un aviso cada vez que un técnico se mueve o cambia de paso
router.get("/eventos", scopeDesdeLaDireccion, authMiddleware, soloAdmin, eventosSeguimiento);

router.use(authMiddleware);

// Técnico: jornada y ubicación
router.get("/mi-jornada", miJornada);
router.post("/jornada/iniciar", iniciarJornada);
router.post("/jornada/terminar", terminarJornada);
router.post("/ubicaciones", validate(ubicacionesSchema), recibirUbicaciones);
// Giró el celular: solo el rumbo, para que el cono del mapa gire al instante
router.post("/rumbo", validate(rumboSchema), recibirRumbo);

// Técnico: sus visitas y los pasos de cada una
router.get("/mis-visitas", misVisitas);
router.post("/visitas/:id/iniciar", validate({ params: idParamSchema, body: iniciarVisitaSchema }), iniciarVisita);
router.post("/visitas/:id/llegue", validate({ params: idParamSchema, body: llegueSchema }), llegueVisita);
router.post("/visitas/:id/terminar", validate({ params: idParamSchema }), terminarVisita);
// "Iniciar ruta" en cualquier ticket asignado al técnico (no hace falta que el admin lo marque)
router.post(
  "/tickets/:incidentId/iniciar-ruta",
  validate({ params: incidentIdParamSchema, body: iniciarVisitaSchema }),
  iniciarRutaTicket
);

// Coordinador (solo administrador): enviar y cancelar visitas
router.post("/desplazamientos", soloAdmin, validate(enviarDesplazamientoSchema), enviarADesplazamiento);
router.post("/visitas/:id/cancelar", soloAdmin, validate({ params: idParamSchema }), cancelarVisita);

// Coordinador (solo administrador): mapa con los técnicos y el recorrido de un día
router.get("/tecnicos", soloAdmin, tecnicosEnMapa);
router.get("/tecnicos/:id/ruta", soloAdmin, validate({ params: idParamSchema, query: rutaQuerySchema }), rutaDelDia);

// Coordinador (solo administrador): los puntos de venta en el mapa, buscarlos, ubicarlos o moverlos a mano y quitarlos
router.get("/puntos", soloAdmin, puntosEnMapa);
router.get("/puntos/buscar", soloAdmin, buscarPuntos);
router.put("/puntos/:id", soloAdmin, validate({ params: idParamSchema, body: moverPuntoSchema }), moverPunto);
router.delete("/puntos/:id", soloAdmin, validate({ params: idParamSchema }), quitarPunto);

// La sede: todos la pueden ver; solo el administrador la marca
router.get("/sede", equipoOnly, verSede);
router.put("/sede", soloAdmin, validate(sedeSchema), guardarSede);

// Equipo (admin, técnico, desarrollador): ver la visita de un ticket
router.get("/tickets/:incidentId/visita", equipoOnly, validate({ params: incidentIdParamSchema }), visitaDelTicket);

export default router;
