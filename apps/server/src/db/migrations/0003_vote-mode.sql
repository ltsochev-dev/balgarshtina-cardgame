ALTER TABLE "rounds" ALTER COLUMN "judge_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "plays" ADD COLUMN "votes" integer;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "mode" text DEFAULT 'judge' NOT NULL;