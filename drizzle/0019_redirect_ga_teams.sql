ALTER TYPE "public"."location_kind" ADD VALUE 'teams';--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "ga_measurement_id" text;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "redirect_url" text;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "redirect_with_details" boolean DEFAULT false NOT NULL;