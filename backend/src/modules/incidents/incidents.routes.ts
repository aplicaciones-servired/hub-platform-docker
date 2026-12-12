import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  createIncident,
  listIncidents,
  getIncident,
  updateIncident,
  addComment,
  updateComment,
  getStats,
  getAgentes,
  getTechnicians,
  getDesarrolladores,
  deleteIncident,
  exportIncidents,
  unreadCount,
  markSeen,
  reabrirIncident,
} from "./incidents.controller";
import { listarMensajes, enviarMensaje } from "./mensajes.controller";
import { enviarADesarrollo, devolverDeDesarrollo, resolverDesarrollo, tomarTicket, soltarTicket } from "./desarrollo.controller";
import { validate } from "../../middlewares/validate";
import {
  createIncidentSchema,
  updateIncidentSchema,
  commentSchema,
  mensajeSchema,
    motivoDesarrolloSchema,
    devolverDesarrolloSchema,
  solucionDesarrolloSchema,
  listIncidentsQuerySchema,
  statsQuerySchema,
  exportQuerySchema,
  uuidParamsSchema,
} from "./incidents.schema";
import { authMiddleware } from "../../middlewares/auth";
import { adminOnly, equipoOnly, soloAdmin } from "../../middlewares/admin";
import { z } from "zod";
import { claveDeLimite } from "../../lib/limites";

const router = Router();

// Por persona (no por IP): ver lib/limites.ts
const incidentsLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  keyGenerator: claveDeLimite,
  message: { error: "Demasiadas solicitudes. Intenta de nuevo en 1 minuto." },
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(authMiddleware);
router.use(incidentsLimiter);

router.post("/", validate(createIncidentSchema), createIncident);
// Lista de técnicos: la usan admin y técnicos para asignar, y el desarrollador para devolver
router.get("/technicians", equipoOnly, getTechnicians);
router.get("/desarrolladores", soloAdmin, getDesarrolladores);
router.get("/agentes", adminOnly, getAgentes);
router.get("/stats", adminOnly, validate(statsQuerySchema), getStats);
router.get("/export-data", adminOnly, validate(exportQuerySchema), exportIncidents);
router.get("/unread-count", adminOnly, unreadCount);
router.patch("/mark-seen", adminOnly, markSeen);
router.get("/", validate(listIncidentsQuerySchema), listIncidents);
router.get("/:id", validate({ params: uuidParamsSchema }), getIncident);
router.patch("/:id", adminOnly, validate({ body: updateIncidentSchema, params: uuidParamsSchema }), updateIncident);
router.delete("/:id", adminOnly, validate({ params: uuidParamsSchema }), deleteIncident);
// Chat de seguimiento
router.get("/:id/mensajes", validate({ params: uuidParamsSchema }), listarMensajes);
router.post("/:id/mensajes", validate({ body: mensajeSchema, params: uuidParamsSchema }), enviarMensaje);
// Área de Desarrollo
router.post("/:id/desarrollo", validate({ body: motivoDesarrolloSchema, params: uuidParamsSchema }), enviarADesarrollo);
router.post("/:id/devolver", validate({ body: devolverDesarrolloSchema, params: uuidParamsSchema }), devolverDeDesarrollo);
router.post("/:id/tomar", validate({ params: uuidParamsSchema }), tomarTicket);
router.post("/:id/soltar", validate({ params: uuidParamsSchema }), soltarTicket);
router.post("/:id/resolver-desarrollo", validate({ body: solucionDesarrolloSchema, params: uuidParamsSchema }), resolverDesarrollo);
// Reabrir: admin o quien lo resolvió (se revisa dentro, por eso no lleva adminOnly)
router.post("/:id/reabrir", validate({ params: uuidParamsSchema }), reabrirIncident);
router.post("/:id/comments", validate({ body: commentSchema, params: uuidParamsSchema }), addComment);
router.patch(
  "/:id/comments/:commentId",
  validate({ body: commentSchema, params: z.object({ id: z.string().uuid(), commentId: z.string().uuid() }) }),
  updateComment
);

export default router;