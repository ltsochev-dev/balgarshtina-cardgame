CREATE TABLE "game_players" (
	"id" serial PRIMARY KEY NOT NULL,
	"game_id" integer NOT NULL,
	"player_id" text NOT NULL,
	"nickname" text NOT NULL,
	"score" integer NOT NULL,
	"is_winner" boolean DEFAULT false NOT NULL,
	"left_early" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" serial PRIMARY KEY NOT NULL,
	"room_code" text NOT NULL,
	"locale" varchar(10) NOT NULL,
	"settings" jsonb NOT NULL,
	"end_reason" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plays" (
	"id" serial PRIMARY KEY NOT NULL,
	"round_id" integer NOT NULL,
	"game_player_id" integer NOT NULL,
	"card_ids" integer[] NOT NULL,
	"won" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rounds" (
	"id" serial PRIMARY KEY NOT NULL,
	"game_id" integer NOT NULL,
	"number" integer NOT NULL,
	"judge_id" integer NOT NULL,
	"prompt_card_id" integer NOT NULL,
	"winner_id" integer
);
--> statement-breakpoint
ALTER TABLE "game_players" ADD CONSTRAINT "game_players_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plays" ADD CONSTRAINT "plays_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plays" ADD CONSTRAINT "plays_game_player_id_game_players_id_fk" FOREIGN KEY ("game_player_id") REFERENCES "public"."game_players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_judge_id_game_players_id_fk" FOREIGN KEY ("judge_id") REFERENCES "public"."game_players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_winner_id_game_players_id_fk" FOREIGN KEY ("winner_id") REFERENCES "public"."game_players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "game_players_game_id_player_id_idx" ON "game_players" USING btree ("game_id","player_id");--> statement-breakpoint
CREATE INDEX "games_ended_at_idx" ON "games" USING btree ("ended_at");--> statement-breakpoint
CREATE INDEX "plays_round_id_idx" ON "plays" USING btree ("round_id");--> statement-breakpoint
CREATE INDEX "plays_game_player_id_idx" ON "plays" USING btree ("game_player_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rounds_game_id_number_idx" ON "rounds" USING btree ("game_id","number");--> statement-breakpoint
CREATE INDEX "rounds_prompt_card_id_idx" ON "rounds" USING btree ("prompt_card_id");