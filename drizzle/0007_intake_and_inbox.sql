CREATE TYPE "public"."request_type" AS ENUM('bug', 'feature', 'feedback', 'other');--> statement-breakpoint
CREATE TYPE "public"."request_outcome" AS ENUM('new', 'needs_information', 'accepted', 'duplicate', 'declined');--> statement-breakpoint
CREATE TABLE "inbox_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"recipient_id" text NOT NULL,
	"event_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"issue_id" uuid,
	"request_id" uuid,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inbox_event_recipient_unique" UNIQUE("workspace_id","event_id","recipient_id"),
	CONSTRAINT "inbox_has_target" CHECK (("inbox_items"."issue_id" is not null) <> ("inbox_items"."request_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "request_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"type" "request_type" NOT NULL,
	"title" text NOT NULL,
	"context" text DEFAULT '' NOT NULL,
	"source_url" text,
	"customer" text,
	"reporter_id" text,
	"outcome" "request_outcome" DEFAULT 'new' NOT NULL,
	"issue_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "requests_workspace_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "requests_decision_link" CHECK (("requests"."outcome" in ('accepted', 'duplicate')) = ("requests"."issue_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_issue_in_workspace" FOREIGN KEY ("workspace_id","issue_id") REFERENCES "public"."issues"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_request_in_workspace" FOREIGN KEY ("workspace_id","request_id") REFERENCES "public"."requests"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_activity" ADD CONSTRAINT "request_activity_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_activity" ADD CONSTRAINT "request_activity_request_in_workspace" FOREIGN KEY ("workspace_id","request_id") REFERENCES "public"."requests"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_team_in_workspace" FOREIGN KEY ("workspace_id","team_id") REFERENCES "public"."teams"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_issue_in_workspace" FOREIGN KEY ("workspace_id","issue_id") REFERENCES "public"."issues"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inbox_recipient_timeline" ON "inbox_items" USING btree ("workspace_id","recipient_id","created_at");--> statement-breakpoint
CREATE INDEX "request_activity_timeline" ON "request_activity" USING btree ("workspace_id","request_id","created_at");--> statement-breakpoint
CREATE INDEX "requests_scope" ON "requests" USING btree ("workspace_id","team_id","outcome","updated_at");--> statement-breakpoint
CREATE INDEX "requests_issue" ON "requests" USING btree ("workspace_id","issue_id");
--> statement-breakpoint
CREATE INDEX issues_search_text ON issues USING gin (to_tsvector('simple', title || ' ' || description)) WHERE archived_at IS NULL;
--> statement-breakpoint
CREATE INDEX projects_search_text ON projects USING gin (to_tsvector('simple', title));
