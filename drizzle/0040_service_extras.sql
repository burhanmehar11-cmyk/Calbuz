ALTER TABLE "bookings" ADD COLUMN "extras" jsonb;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "total_minor" integer;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "extras" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD COLUMN "extras" text;