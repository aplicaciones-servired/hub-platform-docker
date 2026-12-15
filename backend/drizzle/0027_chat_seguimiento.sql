ALTER TABLE "incident_comments" ADD COLUMN "autor_id" uuid;--> statement-breakpoint
ALTER TABLE "incident_comments" ADD COLUMN "tipo" varchar(20) DEFAULT 'mensaje' NOT NULL;--> statement-breakpoint
ALTER TABLE "incident_comments" ADD COLUMN "interno" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "incident_comments" ADD COLUMN "imagenes" text[];--> statement-breakpoint
ALTER TABLE "incident_comments" ADD CONSTRAINT "incident_comments_autor_id_users_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
UPDATE "incident_comments" c
SET "autor_id" = u."id"
FROM "users" u
WHERE c."autor_id" IS NULL
  AND u."nombre" = c."autor"
  AND (SELECT count(*) FROM "users" u2 WHERE u2."nombre" = c."autor") = 1;