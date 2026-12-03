CREATE TYPE "public"."issue_relation_kind" AS ENUM('parent', 'blocks', 'duplicates');--> statement-breakpoint
CREATE TABLE "cycle_schedules" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"cadence_days" integer NOT NULL,
	CONSTRAINT "cycle_schedules_cadence_valid" CHECK ("cycle_schedules"."cadence_days" in (7, 14, 21, 28))
);
--> statement-breakpoint
CREATE TABLE "cycles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "cycles_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "cycles_workspace_number_unique" UNIQUE("workspace_id","number"),
	CONSTRAINT "cycles_end_follows_start" CHECK ("cycles"."ends_at" > "cycles"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "issue_relations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"target_id" uuid NOT NULL,
	"kind" "issue_relation_kind" NOT NULL,
	CONSTRAINT "issue_relations_unique" UNIQUE("workspace_id","kind","source_id","target_id"),
	CONSTRAINT "issue_relations_endpoints_distinct" CHECK ("issue_relations"."source_id" <> "issue_relations"."target_id")
);
--> statement-breakpoint
CREATE TABLE "issue_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"title" text NOT NULL,
	"view" text NOT NULL,
	"filters" jsonb NOT NULL,
	CONSTRAINT "issue_views_owner_title_unique" UNIQUE("workspace_id","owner_id","title"),
	CONSTRAINT "issue_views_valid_view" CHECK ("issue_views"."view" in ('list', 'board'))
);
--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "estimate" integer;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "cycle_id" uuid;--> statement-breakpoint
ALTER TABLE "cycle_schedules" ADD CONSTRAINT "cycle_schedules_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycles" ADD CONSTRAINT "cycles_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_relations" ADD CONSTRAINT "issue_relations_source_in_workspace" FOREIGN KEY ("workspace_id","source_id") REFERENCES "public"."issues"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_relations" ADD CONSTRAINT "issue_relations_target_in_workspace" FOREIGN KEY ("workspace_id","target_id") REFERENCES "public"."issues"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_views" ADD CONSTRAINT "issue_views_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_views" ADD CONSTRAINT "issue_views_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cycles_one_active_per_workspace" ON "cycles" USING btree ("workspace_id") WHERE "cycles"."closed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "issue_relations_one_parent" ON "issue_relations" USING btree ("workspace_id","source_id") WHERE "issue_relations"."kind" = 'parent';--> statement-breakpoint
CREATE INDEX "issue_relations_target_index" ON "issue_relations" USING btree ("workspace_id","target_id");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_cycle_in_workspace" FOREIGN KEY ("workspace_id","cycle_id") REFERENCES "public"."cycles"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issues_workspace_cycle_index" ON "issues" USING btree ("workspace_id","cycle_id");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_estimate_range" CHECK ("issues"."estimate" between 1 and 100);