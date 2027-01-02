ALTER TABLE "song_member_prefs" ADD COLUMN "capo_moves_song" boolean;--> statement-breakpoint
ALTER TABLE "song_member_prefs" ADD COLUMN "capo_moved_from" integer DEFAULT 0 NOT NULL;