import { Router } from "express";
import rateLimit from "express-rate-limit";
import { sendMessage, getHistory } from "./chat.controller";
import { authMiddleware } from "../../middlewares/auth";
import { validate } from "../../middlewares/validate";
import { claveDeLimite } from "../../lib/limites";
import { sendMessageSchema, historyQuerySchema } from "./chat.schema";

const router = Router();

// Enviar mensajes al bot: 60 por minuto por persona
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: claveDeLimite,
  message: { error: "Demasiadas solicitudes. Intenta de nuevo en 1 minuto." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Leer los avisos: cupo aparte y más amplio, porque la app los revisa sola cada 15 s
// (antes compartía el cupo de 60 con el bot y además se contaba por IP)
const historialLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  keyGenerator: claveDeLimite,
  message: { error: "Demasiadas solicitudes. Intenta de nuevo en 1 minuto." },
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(authMiddleware);

router.post("/message", chatLimiter, validate(sendMessageSchema), sendMessage);
router.get("/history", historialLimiter, validate(historyQuerySchema), getHistory);

export default router;
