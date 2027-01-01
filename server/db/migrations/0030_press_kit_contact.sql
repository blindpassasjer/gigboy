ALTER TABLE "press_kits" ADD COLUMN "tagline" text;--> statement-breakpoint
ALTER TABLE "press_kits" ADD COLUMN "contact_name" text;--> statement-breakpoint
ALTER TABLE "press_kits" ADD COLUMN "contact_phone" text;--> statement-breakpoint
ALTER TABLE "press_kits" ADD COLUMN "contact_email" text;--> statement-breakpoint
ALTER TABLE "press_kits" ADD COLUMN "links" jsonb DEFAULT '[]'::jsonb NOT NULL;