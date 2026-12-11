CREATE TYPE "public"."staff_role" AS ENUM('owner', 'operations', 'support', 'finance', 'analyst');--> statement-breakpoint
CREATE TABLE "activity_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version" smallint DEFAULT 1 NOT NULL,
	"key" text NOT NULL,
	"category" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"environment" text NOT NULL,
	"business_id" uuid,
	"actor_type" text NOT NULL,
	"actor_id" text,
	"target_type" text,
	"target_id" text,
	"channel" text NOT NULL,
	"result" text NOT NULL,
	"reason_code" text,
	"trace_id" text,
	"caused_by" uuid,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_staff" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"role" "staff_role" NOT NULL,
	"totp_secret" text,
	"totp_pending_secret" text,
	"totp_enrolled_at" timestamp with time zone,
	"totp_last_step" integer,
	"mfa_failures" integer DEFAULT 0 NOT NULL,
	"mfa_locked_until" timestamp with time zone,
	"granted_by" uuid,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "support_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"author_id" uuid,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "staff_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "platform_staff" ADD CONSTRAINT "platform_staff_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_staff" ADD CONSTRAINT "platform_staff_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_notes" ADD CONSTRAINT "support_notes_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_notes" ADD CONSTRAINT "support_notes_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_events_time_idx" ON "activity_events" USING btree ("occurred_at","id");--> statement-breakpoint
CREATE INDEX "activity_events_business_time_idx" ON "activity_events" USING btree ("business_id","occurred_at");--> statement-breakpoint
CREATE INDEX "activity_events_actor_time_idx" ON "activity_events" USING btree ("actor_id","occurred_at");--> statement-breakpoint
CREATE INDEX "activity_events_target_idx" ON "activity_events" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "activity_events_trace_idx" ON "activity_events" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "activity_events_category_time_idx" ON "activity_events" USING btree ("category","occurred_at");--> statement-breakpoint
CREATE INDEX "support_notes_business_idx" ON "support_notes" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE OR REPLACE FUNCTION "activity_events_append_only"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'activity_events is append-only: % is not allowed', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "activity_events_no_update_delete" BEFORE UPDATE OR DELETE ON "activity_events" FOR EACH ROW EXECUTE FUNCTION "activity_events_append_only"();--> statement-breakpoint
CREATE TRIGGER "activity_events_no_truncate" BEFORE TRUNCATE ON "activity_events" FOR EACH STATEMENT EXECUTE FUNCTION "activity_events_append_only"();
