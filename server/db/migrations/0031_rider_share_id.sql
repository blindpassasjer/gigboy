ALTER TABLE "band_riders" ADD COLUMN "public_share_id" text;--> statement-breakpoint
ALTER TABLE "band_riders" ADD CONSTRAINT "band_riders_public_share_id_unique" UNIQUE("public_share_id");--> statement-breakpoint
-- Links that are out there keep working: until now the address was the rider's id.
UPDATE "band_riders" SET "public_share_id" = "id" WHERE "public_share_enabled";
