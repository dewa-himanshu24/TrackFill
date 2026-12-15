CREATE TABLE "reminders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"job_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"due_date" text NOT NULL,
	"time_zone" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"note" text,
	"status" text NOT NULL,
	"claimed_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"email_sent_at" timestamp with time zone,
	"notified_at" timestamp with time zone,
	"queue_job_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminders_status_check" CHECK ("reminders"."status" in ('pending', 'sending', 'sent', 'cancelled', 'failed')),
	CONSTRAINT "reminders_note_length_check" CHECK (char_length("reminders"."note") <= 200),
	CONSTRAINT "reminders_sent_check" CHECK (("reminders"."status" = 'sent') = ("reminders"."sent_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "job_events" DROP CONSTRAINT "job_events_type_check";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "timezone_set_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "reminder_emails" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reminders_one_active_per_job" ON "reminders" USING btree ("job_id") WHERE "reminders"."status" in ('pending', 'sending');--> statement-breakpoint
CREATE INDEX "reminders_status_due_idx" ON "reminders" USING btree ("status","due_at");--> statement-breakpoint
CREATE INDEX "reminders_user_id_idx" ON "reminders" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "reminders_user_sent_idx" ON "reminders" USING btree ("user_id","sent_at");--> statement-breakpoint
ALTER TABLE "job_events" ADD CONSTRAINT "job_events_type_check" CHECK ("job_events"."type" in ('created', 'stage-changed', 'edited', 'reminder-sent'));