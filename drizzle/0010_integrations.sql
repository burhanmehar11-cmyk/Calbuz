CREATE TYPE "public"."integration_provider" AS ENUM('google_calendar', 'outlook_calendar', 'zoom', 'stripe', 'paypal');--> statement-breakpoint
ALTER TYPE "public"."location_kind" ADD VALUE 'zoom';--> statement-breakpoint
CREATE TABLE "booking_calendar_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integration_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"provider" "integration_provider" NOT NULL,
	"staff_id" uuid,
	"account_label" text,
	"external_account_id" text NOT NULL,
	"access_token_enc" text,
	"refresh_token_enc" text,
	"expires_at" timestamp with time zone,
	"scopes" text,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_error" text,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "meeting_provider" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "meeting_url" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "meeting_external_id" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "integrations_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "booking_calendar_events" ADD CONSTRAINT "booking_calendar_events_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_calendar_events" ADD CONSTRAINT "booking_calendar_events_connection_id_integration_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."integration_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_connections" ADD CONSTRAINT "integration_connections_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_connections" ADD CONSTRAINT "integration_connections_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "booking_calendar_events_idx" ON "booking_calendar_events" USING btree ("booking_id","connection_id");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_connections_account_idx" ON "integration_connections" USING btree ("business_id","provider","external_account_id");--> statement-breakpoint
CREATE INDEX "integration_connections_business_idx" ON "integration_connections" USING btree ("business_id");--> statement-breakpoint
-- Bookings made before integrations existed have nothing to sync.
UPDATE "bookings" SET "integrations_synced_at" = "created_at";
