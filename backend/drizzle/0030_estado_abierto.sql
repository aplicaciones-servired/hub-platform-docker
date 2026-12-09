-- Estado nuevo "abierto": el ticket llegó y nadie lo tiene.
-- PostgreSQL no deja usar un valor agregado con ADD VALUE en la misma transacción,
-- y Drizzle aplica las migraciones en una sola. Por eso se crea el tipo completo de nuevo.
CREATE TYPE "public"."estado_nuevo" AS ENUM('abierto', 'pendiente', 'en_proceso', 'resuelto');--> statement-breakpoint
ALTER TABLE "incidents" ALTER COLUMN "estado" DROP DEFAULT;--> statement-breakpoint
-- Tickets viejos: los "pendiente" sin técnico (y que nadie de Desarrollo tomó) pasan a "abierto";
-- los "pendiente" con técnico se quedan en "pendiente".
ALTER TABLE "incidents" ALTER COLUMN "estado" TYPE "public"."estado_nuevo" USING (
  CASE
    WHEN "estado" = 'pendiente' AND "tecnico_id" IS NULL AND "atendido_por_id" IS NULL THEN 'abierto'
    ELSE "estado"::text
  END
)::"public"."estado_nuevo";--> statement-breakpoint
DROP TYPE "public"."estado";--> statement-breakpoint
ALTER TYPE "public"."estado_nuevo" RENAME TO "estado";--> statement-breakpoint
ALTER TABLE "incidents" ALTER COLUMN "estado" SET DEFAULT 'abierto';
