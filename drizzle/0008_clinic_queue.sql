CREATE TYPE "public"."message_job_kind" AS ENUM('queue_ticket', 'turn_alert', 'follow_up');--> statement-breakpoint
CREATE TYPE "public"."message_job_status" AS ENUM('pending', 'sending', 'sent', 'failed', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."queue_status" AS ENUM('waiting', 'serving', 'completed', 'no_show');--> statement-breakpoint
CREATE TABLE "clinic_queues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"resource_key" text NOT NULL,
	"date" date NOT NULL,
	"next_ticket" integer DEFAULT 1 NOT NULL,
	"delay_minutes" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"kind" "message_job_kind" NOT NULL,
	"dedupe_key" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"status" "message_job_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"reason" text,
	"provider" text,
	"provider_message_id" text,
	"delivery_status" text,
	"locked_until" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_jobs_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "whatsapp_opt_outs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone" text NOT NULL,
	"business_id" uuid,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "queue_ticket" integer;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "queue_date" date;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "queue_status" "queue_status";--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "queue_called_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "queue_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "whatsapp_opt_in" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "clinic_queue_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "follow_up_days" integer DEFAULT 7;--> statement-breakpoint
ALTER TABLE "clinic_queues" ADD CONSTRAINT "clinic_queues_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_jobs" ADD CONSTRAINT "message_jobs_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_jobs" ADD CONSTRAINT "message_jobs_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_opt_outs" ADD CONSTRAINT "whatsapp_opt_outs_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "clinic_queues_key_idx" ON "clinic_queues" USING btree ("business_id","resource_key","date");--> statement-breakpoint
CREATE INDEX "message_jobs_due_idx" ON "message_jobs" USING btree ("status","due_at");--> statement-breakpoint
CREATE INDEX "message_jobs_booking_idx" ON "message_jobs" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "whatsapp_opt_outs_phone_idx" ON "whatsapp_opt_outs" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "bookings_queue_idx" ON "bookings" USING btree ("business_id","queue_date");