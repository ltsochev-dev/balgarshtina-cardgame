ALTER TABLE "cards" ADD COLUMN "import_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "cards_pack_id_import_id_idx" ON "cards" USING btree ("pack_id","import_id");