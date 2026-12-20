-- Songs get separate "Music by" (composer) and "Lyrics by" (lyricist) fields in place of the single
-- Author field (issue #61). Author meant whoever wrote the song, so it is copied into both.
ALTER TABLE "songs" ADD COLUMN "composer" text;--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "lyricist" text;--> statement-breakpoint
UPDATE "songs" SET "composer" = "author", "lyricist" = "author" WHERE "author" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "songs" DROP COLUMN "author";
