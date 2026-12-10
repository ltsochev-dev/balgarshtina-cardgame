CREATE TABLE "admin_users" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "card_locales" (
	"id" serial PRIMARY KEY NOT NULL,
	"card_id" integer NOT NULL,
	"locale" varchar(10) NOT NULL,
	"text" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cards" (
	"id" serial PRIMARY KEY NOT NULL,
	"pack_id" integer NOT NULL,
	"type" text NOT NULL,
	"pick" smallint,
	"draw" smallint DEFAULT 0 NOT NULL,
	"text" text NOT NULL,
	"nsfw" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cards_type_pick_draw" CHECK (("cards"."type" = 'prompt' AND "cards"."pick" BETWEEN 1 AND 3 AND "cards"."draw" >= 0)
        OR ("cards"."type" = 'response' AND "cards"."pick" IS NULL AND "cards"."draw" = 0))
);
--> statement-breakpoint
CREATE TABLE "pack_locales" (
	"id" serial PRIMARY KEY NOT NULL,
	"pack_id" integer NOT NULL,
	"locale" varchar(10) NOT NULL,
	"name" text,
	"description" text
);
--> statement-breakpoint
CREATE TABLE "packs" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"is_official" boolean DEFAULT true NOT NULL,
	"owner_id" integer,
	"nsfw" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "packs_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "room_snapshots" (
	"code" text PRIMARY KEY NOT NULL,
	"state" jsonb NOT NULL,
	"version" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "card_locales" ADD CONSTRAINT "card_locales_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_pack_id_packs_id_fk" FOREIGN KEY ("pack_id") REFERENCES "public"."packs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pack_locales" ADD CONSTRAINT "pack_locales_pack_id_packs_id_fk" FOREIGN KEY ("pack_id") REFERENCES "public"."packs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "card_locales_card_id_locale_idx" ON "card_locales" USING btree ("card_id","locale");--> statement-breakpoint
CREATE INDEX "cards_pack_id_idx" ON "cards" USING btree ("pack_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pack_locales_pack_id_locale_idx" ON "pack_locales" USING btree ("pack_id","locale");