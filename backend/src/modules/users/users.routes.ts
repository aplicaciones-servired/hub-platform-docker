import { Router } from "express";
import { createUser, listUsers, updateUser, toggleUserStatus, resetPassword, deleteUser } from "./users.controller";
import { authMiddleware } from "../../middlewares/auth";
import { soloAdmin } from "../../middlewares/admin";
import { validate } from "../../middlewares/validate";
import { createUserSchema, updateUserSchema, uuidParamsSchema, listUsersQuerySchema, resetPasswordSchema } from "./users.schema";

const router = Router();

// Gestión de usuarios: solo el administrador (el técnico ya no crea, edita ni ve usuarios)

router.post("/", authMiddleware, soloAdmin, validate(createUserSchema), createUser);
router.get("/", authMiddleware, soloAdmin, validate(listUsersQuerySchema), listUsers);
router.patch("/:id", authMiddleware, soloAdmin, validate({ body: updateUserSchema.body, params: uuidParamsSchema }), updateUser);
router.patch("/:id/toggle-status", authMiddleware, soloAdmin, validate({ params: uuidParamsSchema }), toggleUserStatus);
router.patch("/:id/reset-password", authMiddleware, soloAdmin, validate({ body: resetPasswordSchema, params: uuidParamsSchema }), resetPassword);
router.delete("/:id", authMiddleware, soloAdmin, validate({ params: uuidParamsSchema }), deleteUser);

export default router;
