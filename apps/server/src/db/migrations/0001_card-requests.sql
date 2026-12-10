CREATE TABLE "card_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"pick" smallint,
	"text" text NOT NULL,
	"locale" varchar(10) DEFAULT 'bg' NOT NULL,
	"match_key" text NOT NULL,
	"nsfw" boolean DEFAULT false NOT NULL,
	"author_name" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"review_note" text,
	"card_id" integer,
	"reviewed_by" integer,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_requests_type_pick" CHECK (("card_requests"."type" = 'prompt' AND "card_requests"."pick" BETWEEN 1 AND 3)
        OR ("card_requests"."type" = 'response' AND "card_requests"."pick" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "card_requests" ADD CONSTRAINT "card_requests_card_id_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."cards"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_requests" ADD CONSTRAINT "card_requests_reviewed_by_admin_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "card_requests_locale_match_key_idx" ON "card_requests" USING btree ("locale","match_key");--> statement-breakpoint
CREATE INDEX "card_requests_status_created_at_idx" ON "card_requests" USING btree ("status","created_at");