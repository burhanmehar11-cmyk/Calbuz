ALTER TYPE "public"."integration_provider" ADD VALUE 'team_chat';--> statement-breakpoint
ALTER TYPE "public"."integration_provider" ADD VALUE 'hubspot';--> statement-breakpoint
ALTER TYPE "public"."integration_provider" ADD VALUE 'mailchimp';--> statement-breakpoint
CREATE TABLE "booking_crm_records" (
	"booking_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_crm_records_booking_id_connection_id_pk" PRIMARY KEY("booking_id","connection_id")
);
--> statement-breakpoint
ALTER TABLE "booking_crm_records" ADD CONSTRAINT "booking_crm_records_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_crm_records" ADD CONSTRAINT "booking_crm_records_connection_id_integration_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."integration_connections"("id") ON DELETE cascade ON UPDATE no action;