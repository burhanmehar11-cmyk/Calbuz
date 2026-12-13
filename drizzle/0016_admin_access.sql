CREATE TABLE "console_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"retention_days" integer DEFAULT 30 NOT NULL,
	"shared_threshold" integer DEFAULT 2 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sign_in_ips" (
	"user_id" uuid NOT NULL,
	"ip" text NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sign_in_ips_user_id_ip_pk" PRIMARY KEY("user_id","ip")
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "trial_requested" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "signup_source" text;--> statement-breakpoint
ALTER TABLE "sign_in_ips" ADD CONSTRAINT "sign_in_ips_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sign_in_ips_match_idx" ON "sign_in_ips" USING btree ("ip","last_seen");--> statement-breakpoint
CREATE INDEX "sign_in_ips_expiry_idx" ON "sign_in_ips" USING btree ("last_seen");