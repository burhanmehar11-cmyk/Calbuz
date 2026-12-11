CREATE TYPE "public"."contact_mode" AS ENUM('whatsapp', 'email', 'both');--> statement-breakpoint
ALTER TYPE "public"."language" ADD VALUE 'ar';--> statement-breakpoint
ALTER TYPE "public"."language" ADD VALUE 'es';--> statement-breakpoint
ALTER TYPE "public"."language" ADD VALUE 'fr';--> statement-breakpoint
CREATE TABLE "single_use_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"token" text NOT NULL,
	"label" text,
	"used_at" timestamp with time zone,
	"booking_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "single_use_links_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "clients" ALTER COLUMN "phone" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "invitee_timezone" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "confirmation_email_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "reminder_email_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "country" text DEFAULT 'PK' NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "contact_mode" "contact_mode" DEFAULT 'whatsapp' NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "questions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "single_use_links" ADD CONSTRAINT "single_use_links_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "single_use_links" ADD CONSTRAINT "single_use_links_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "single_use_links" ADD CONSTRAINT "single_use_links_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "single_use_links_service_idx" ON "single_use_links" USING btree ("service_id");--> statement-breakpoint
CREATE UNIQUE INDEX "clients_business_email_idx" ON "clients" USING btree ("business_id","email");