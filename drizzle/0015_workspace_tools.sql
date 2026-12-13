ALTER TYPE "public"."message_job_kind" ADD VALUE 'appointment_reminder';--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "series_id" uuid;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "discounted_total" integer;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "reminder_consent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "trial_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "brand_color" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "brand_headline" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "custom_domain" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "domain_challenge" uuid DEFAULT gen_random_uuid();--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "round_robin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "automatic_reminders" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "reminder_credits" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "api_key_hash" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "webhook_url" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "webhook_secret" text;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "allow_recurring" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "coupon_code" text;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "coupon_percent" integer;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "portal_token_hash" text;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "portal_role" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_custom_domain_unique" UNIQUE("custom_domain");--> statement-breakpoint
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_api_key_hash_unique" UNIQUE("api_key_hash");--> statement-breakpoint
ALTER TABLE "staff" ADD CONSTRAINT "staff_portal_token_hash_unique" UNIQUE("portal_token_hash");