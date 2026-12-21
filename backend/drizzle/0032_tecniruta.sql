CREATE TABLE "desplazamientos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"tecnico_id" uuid NOT NULL,
	"enviado_por_id" uuid,
	"jornada_id" uuid,
	"estado" varchar(20) DEFAULT 'enviado' NOT NULL,
	"enviado_at" timestamp DEFAULT now() NOT NULL,
	"inicio_at" timestamp,
	"llegada_at" timestamp,
	"fin_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "jornadas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tecnico_id" uuid NOT NULL,
	"inicio_at" timestamp DEFAULT now() NOT NULL,
	"fin_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "punto_ubicaciones" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"actualizada_por_id" uuid,
	"actualizada_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ubicaciones" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tecnico_id" uuid NOT NULL,
	"jornada_id" uuid NOT NULL,
	"desplazamiento_id" uuid,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"precision_m" integer,
	"tomada_at" timestamp NOT NULL,
	"recibida_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "desplazamientos" ADD CONSTRAINT "desplazamientos_incident_id_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "desplazamientos" ADD CONSTRAINT "desplazamientos_tecnico_id_users_id_fk" FOREIGN KEY ("tecnico_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "desplazamientos" ADD CONSTRAINT "desplazamientos_enviado_por_id_users_id_fk" FOREIGN KEY ("enviado_por_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "desplazamientos" ADD CONSTRAINT "desplazamientos_jornada_id_jornadas_id_fk" FOREIGN KEY ("jornada_id") REFERENCES "public"."jornadas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jornadas" ADD CONSTRAINT "jornadas_tecnico_id_users_id_fk" FOREIGN KEY ("tecnico_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "punto_ubicaciones" ADD CONSTRAINT "punto_ubicaciones_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "punto_ubicaciones" ADD CONSTRAINT "punto_ubicaciones_actualizada_por_id_users_id_fk" FOREIGN KEY ("actualizada_por_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ubicaciones" ADD CONSTRAINT "ubicaciones_tecnico_id_users_id_fk" FOREIGN KEY ("tecnico_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ubicaciones" ADD CONSTRAINT "ubicaciones_jornada_id_jornadas_id_fk" FOREIGN KEY ("jornada_id") REFERENCES "public"."jornadas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ubicaciones" ADD CONSTRAINT "ubicaciones_desplazamiento_id_desplazamientos_id_fk" FOREIGN KEY ("desplazamiento_id") REFERENCES "public"."desplazamientos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "desplazamientos_incident_idx" ON "desplazamientos" USING btree ("incident_id");--> statement-breakpoint
CREATE INDEX "desplazamientos_tecnico_estado_idx" ON "desplazamientos" USING btree ("tecnico_id","estado");--> statement-breakpoint
CREATE INDEX "jornadas_tecnico_inicio_idx" ON "jornadas" USING btree ("tecnico_id","inicio_at");--> statement-breakpoint
CREATE UNIQUE INDEX "jornadas_una_activa_idx" ON "jornadas" USING btree ("tecnico_id") WHERE "jornadas"."fin_at" IS NULL;--> statement-breakpoint
CREATE INDEX "ubicaciones_tecnico_tomada_idx" ON "ubicaciones" USING btree ("tecnico_id","tomada_at");--> statement-breakpoint
CREATE INDEX "ubicaciones_jornada_idx" ON "ubicaciones" USING btree ("jornada_id");