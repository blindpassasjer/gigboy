CREATE TABLE "gig_availability" (
	"gig_id" text NOT NULL,
	"user_id" text NOT NULL,
	"band_id" text NOT NULL,
	"status" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gig_availability_gig_id_user_id_pk" PRIMARY KEY("gig_id","user_id"),
	CONSTRAINT "gig_availability_status_check" CHECK ("gig_availability"."status" in ('yes', 'no', 'maybe'))
);
--> statement-breakpoint
ALTER TABLE "gig_availability" ADD CONSTRAINT "gig_availability_gig_id_gigs_id_fk" FOREIGN KEY ("gig_id") REFERENCES "public"."gigs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gig_availability" ADD CONSTRAINT "gig_availability_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gig_availability" ADD CONSTRAINT "gig_availability_band_id_bands_id_fk" FOREIGN KEY ("band_id") REFERENCES "public"."bands"("id") ON DELETE cascade ON UPDATE no action;