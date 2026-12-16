import { Router } from "express";
import rateLimit from "express-rate-limit";
import { register, login, me, refresh, logout, buscarSucursales, cambiarMiContrasena } from "./auth.controller";
import { validate } from "../../middlewares/validate";
import { loginSchema, registerSchema, cambiarMiContrasenaSchema } from "./auth.schema";
import { authMiddleware } from "../../middlewares/auth";
import { claveDeLimite } from "../../lib/limites";

const router = Router();

const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { error: "Demasiados intentos. Intenta de nuevo en 1 minuto." },
  standardHeaders: true,
  legacyHeaders: false,
});

const refreshLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: "Demasiadas solicitudes. Intenta de nuevo en 1 minuto." },
  standardHeaders: true,
  legacyHeaders: false,
});

router.post("/register", authLimiter, validate(registerSchema), register);
router.post("/login", authLimiter, validate(loginSchema), login);
router.get("/me", authMiddleware, me);
// Cambiar mi contraseña (admin, técnico y desarrollador; solo la propia): 5 intentos por minuto para que no se pueda adivinar la actual
const cambiarContrasenaLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  keyGenerator: claveDeLimite, // por persona, no por IP (en una oficina todos salen por la misma IP)
  message: { error: "Demasiados intentos. Intenta de nuevo en 1 minuto." },
  standardHeaders: true,
  legacyHeaders: false,
});
router.patch("/password", authMiddleware, cambiarContrasenaLimiter, validate(cambiarMiContrasenaSchema), cambiarMiContrasena);
router.post("/refresh", refreshLimiter, refresh);
router.post("/logout", refreshLimiter, logout);

// Ruta para el autocompletado del login (pública)
router.get("/sucursales", buscarSucursales); 

export default router;