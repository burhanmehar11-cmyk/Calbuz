CREATE TABLE "booking_copies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"email" text NOT NULL,
	"service_ids" jsonb,
	"staff_ids" jsonb,
	"status" text DEFAULT 'asked' NOT NULL,
	"token" text NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"asks" integer DEFAULT 1 NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_copies_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "booking_copies" ADD CONSTRAINT "booking_copies_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "booking_copies_email_idx" ON "booking_copies" USING btree ("business_id","email");