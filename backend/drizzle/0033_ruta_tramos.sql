ALTER TABLE "company_settings" ADD COLUMN "sede_lat" double precision;--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "sede_lng" double precision;--> statement-breakpoint
ALTER TABLE "desplazamientos" ADD COLUMN "inicio_lat" double precision;--> statement-breakpoint
ALTER TABLE "desplazamientos" ADD COLUMN "inicio_lng" double precision;--> statement-breakpoint
ALTER TABLE "desplazamientos" ADD COLUMN "inicio_direccion" varchar(300);--> statement-breakpoint
ALTER TABLE "desplazamientos" ADD COLUMN "sale_de_sede" boolean;--> statement-breakpoint
ALTER TABLE "desplazamientos" ADD COLUMN "llegada_lat" double precision;--> statement-breakpoint
ALTER TABLE "desplazamientos" ADD COLUMN "llegada_lng" double precision;