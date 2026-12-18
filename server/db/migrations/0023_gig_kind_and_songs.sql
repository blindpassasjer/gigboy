ALTER TABLE "gigs" ADD COLUMN "kind" text DEFAULT 'gig' NOT NULL;--> statement-breakpoint
ALTER TABLE "gigs" ADD COLUMN "song_ids" jsonb;--> statement-breakpoint
ALTER TABLE "gigs" ADD COLUMN "song_list_ids" jsonb;--> statement-breakpoint
ALTER TABLE "gigs" ADD CONSTRAINT "gigs_kind_check" CHECK ("gigs"."kind" in ('gig', 'rehearsal'));