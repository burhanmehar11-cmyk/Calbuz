ALTER TABLE "bookings" ADD COLUMN "guest_emails" text[];--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "round_robin_mode" text DEFAULT 'rotate' NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "max_per_week" integer;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "min_notice_minutes" integer;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "booking_window_days" integer;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "duration_options" integer[];--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "priority" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "max_per_day" integer;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "slug" text;--> statement-breakpoint
CREATE UNIQUE INDEX "staff_business_slug_idx" ON "staff" USING btree ("business_id","slug");