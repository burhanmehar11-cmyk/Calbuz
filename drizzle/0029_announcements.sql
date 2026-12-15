CREATE TABLE "announcement_deliveries" (
	"announcement_key" text NOT NULL,
	"user_id" uuid NOT NULL,
	"emailed_at" timestamp with time zone,
	"skipped" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "announcement_deliveries_announcement_key_user_id_pk" PRIMARY KEY("announcement_key","user_id")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "product_emails" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email_token" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "announcement_deliveries" ADD CONSTRAINT "announcement_deliveries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_email_token_unique" UNIQUE("email_token");