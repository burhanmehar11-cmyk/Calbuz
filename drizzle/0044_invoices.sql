ALTER TYPE "public"."template_key" ADD VALUE 'invoice' BEFORE 'client_reschedule';--> statement-breakpoint
CREATE TABLE "invoice_numbers" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"next" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"booking_id" uuid,
	"label" text NOT NULL,
	"token" text NOT NULL,
	"currency" text NOT NULL,
	"seller" jsonb NOT NULL,
	"buyer" jsonb NOT NULL,
	"lines" jsonb NOT NULL,
	"tax" jsonb,
	"tax_minor" integer DEFAULT 0 NOT NULL,
	"total_minor" integer NOT NULL,
	"issued_on" date NOT NULL,
	"visit_on" date NOT NULL,
	"due_on" date,
	"note" text,
	"emailed_at" timestamp with time zone,
	"emails" integer DEFAULT 0 NOT NULL,
	"voided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "tax_minor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "tax" jsonb;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "bill_to" jsonb;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "tax" jsonb;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "invoicing" jsonb;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "tax_free" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_numbers" ADD CONSTRAINT "invoice_numbers_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_label_idx" ON "invoices" USING btree ("business_id","label");--> statement-breakpoint
CREATE INDEX "invoices_issued_idx" ON "invoices" USING btree ("business_id","issued_on");--> statement-breakpoint
CREATE INDEX "invoices_booking_idx" ON "invoices" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_booking_live_idx" ON "invoices" USING btree ("booking_id") WHERE "invoices"."voided_at" is null;