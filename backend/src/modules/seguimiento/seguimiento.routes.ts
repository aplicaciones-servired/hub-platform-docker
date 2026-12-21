import { Router } from "express";
import { authMiddleware } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { ubicacionesSchema } from "./seguimiento.schema";
import { miJornada, iniciarJornada, terminarJornada, recibirUbicaciones } from "./seguimiento.controller";

// Seguimiento de técnicos (TecniRuta). Todas las rutas piden sesión.
// Las del técnico revisan el rol dentro de cada función.
const router = Router();

router.use(authMiddleware);

// Técnico: jornada y ubicación
router.get("/mi-jornada", miJornada);
router.post("/jornada/iniciar", iniciarJornada);
router.post("/jornada/terminar", terminarJornada);
router.post("/ubicaciones", validate(ubicacionesSchema), recibirUbicaciones);

export default router;
