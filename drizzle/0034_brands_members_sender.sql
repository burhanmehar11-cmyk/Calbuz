CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"external_id" text,
	"active" boolean DEFAULT true NOT NULL,
	"link_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_link_token_unique" UNIQUE("link_token")
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "member_id" uuid;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "member_perk" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "brand_of" uuid;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "staff_limit" integer;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "sender_email" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "sender_name" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "sender_dns" jsonb;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "sender_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "members_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "member_discount_percent" integer;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "member_free_per_quarter" integer;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "members_business_email_idx" ON "members" USING btree ("business_id","email");--> statement-breakpoint
CREATE INDEX "members_external_idx" ON "members" USING btree ("business_id","external_id");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_brand_of_businesses_id_fk" FOREIGN KEY ("brand_of") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;