ALTER TABLE "incidents" ADD COLUMN "en_area_desarrollo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "devuelto_desarrollo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "atendido_por_id" uuid;--> statement-breakpoint
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_atendido_por_id_users_id_fk" FOREIGN KEY ("atendido_por_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;