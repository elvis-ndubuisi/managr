CREATE TABLE "github_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"issue_id" uuid NOT NULL,
	"repository_id" text NOT NULL,
	"repository" text NOT NULL,
	"number" integer NOT NULL,
	"url" text NOT NULL,
	"state" text NOT NULL,
	"provider_updated" timestamp with time zone NOT NULL,
	CONSTRAINT "github_links_pull_request" UNIQUE("workspace_id","repository_id","number")
);
--> statement-breakpoint
CREATE TABLE "provider_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"delivery_id" text NOT NULL,
	"payload" jsonb,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt" timestamp with time zone DEFAULT now() NOT NULL,
	"result" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provider_deliveries_workspace_key" UNIQUE("workspace_id","provider","delivery_id")
);
--> statement-breakpoint
ALTER TABLE "github_links" ADD CONSTRAINT "github_links_issue_in_workspace" FOREIGN KEY ("workspace_id","issue_id") REFERENCES "public"."issues"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_deliveries" ADD CONSTRAINT "provider_deliveries_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "github_links_issue" ON "github_links" USING btree ("workspace_id","issue_id");--> statement-breakpoint
CREATE INDEX "provider_deliveries_queue" ON "provider_deliveries" USING btree ("workspace_id","status","next_attempt");