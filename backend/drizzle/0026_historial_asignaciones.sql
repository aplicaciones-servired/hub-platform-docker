CREATE TABLE "incident_asignaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"de_usuario_id" uuid,
	"a_usuario_id" uuid,
	"asignado_por_id" uuid,
	"tipo" varchar(20) NOT NULL,
	"motivo" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "incident_asignaciones" ADD CONSTRAINT "incident_asignaciones_incident_id_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_asignaciones" ADD CONSTRAINT "incident_asignaciones_de_usuario_id_users_id_fk" FOREIGN KEY ("de_usuario_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_asignaciones" ADD CONSTRAINT "incident_asignaciones_a_usuario_id_users_id_fk" FOREIGN KEY ("a_usuario_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_asignaciones" ADD CONSTRAINT "incident_asignaciones_asignado_por_id_users_id_fk" FOREIGN KEY ("asignado_por_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "incident_asignaciones_incident_id_idx" ON "incident_asignaciones" USING btree ("incident_id");--> statement-breakpoint
CREATE INDEX "incident_asignaciones_de_usuario_idx" ON "incident_asignaciones" USING btree ("de_usuario_id");--> statement-breakpoint
CREATE INDEX "incident_asignaciones_a_usuario_idx" ON "incident_asignaciones" USING btree ("a_usuario_id");
--> statement-breakpoint
INSERT INTO "incident_asignaciones" ("incident_id", "a_usuario_id", "tipo", "created_at")
SELECT "id", "tecnico_id", 'asignacion', COALESCE("updated_at", "created_at")
FROM "incidents"
WHERE "tecnico_id" IS NOT NULL;