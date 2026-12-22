-- Custom SQL migration file, put your code below! --
-- La columna "key" está en schema.ts desde julio (commit 45e48d3), pero ninguna migración la creó.
-- IF NOT EXISTS: si en alguna base ya la crearon a mano, no falla.
ALTER TABLE "company_settings" ADD COLUMN IF NOT EXISTS "key" varchar(10) DEFAULT 'default' NOT NULL;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'company_settings_key_unique') THEN
    ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_key_unique" UNIQUE ("key");
  END IF;
END $$;