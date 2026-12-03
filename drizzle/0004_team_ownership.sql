CREATE TYPE "public"."project_status" AS ENUM('backlog', 'planned', 'in_progress', 'completed', 'canceled');--> statement-breakpoint
CREATE TABLE "project_teams" (
	"workspace_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	CONSTRAINT "project_teams_workspace_id_project_id_team_id_pk" PRIMARY KEY("workspace_id","project_id","team_id")
);
--> statement-breakpoint
CREATE TABLE "team_memberships" (
	"workspace_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "team_memberships_team_id_user_id_pk" PRIMARY KEY("team_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	CONSTRAINT "teams_workspace_id_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "teams_workspace_slug_unique" UNIQUE("workspace_id","slug")
);
--> statement-breakpoint
ALTER TABLE "issues" DROP CONSTRAINT "issues_project_in_workspace";--> statement-breakpoint
ALTER TABLE "issues" DROP CONSTRAINT "issues_cycle_in_workspace";--> statement-breakpoint
ALTER TABLE "cycles" DROP CONSTRAINT "cycles_workspace_id_id_unique";--> statement-breakpoint
ALTER TABLE "cycles" DROP CONSTRAINT "cycles_workspace_number_unique";--> statement-breakpoint
DROP INDEX "cycles_one_active_per_workspace";--> statement-breakpoint
ALTER TABLE "cycle_schedules" DROP CONSTRAINT "cycle_schedules_pkey";--> statement-breakpoint
ALTER TABLE "cycle_schedules" ADD COLUMN "team_id" uuid;--> statement-breakpoint
ALTER TABLE "cycles" ADD COLUMN "team_id" uuid;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "team_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "start_date" date;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "status" "project_status" DEFAULT 'planned' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "lead_team_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "lead_id" text;--> statement-breakpoint
ALTER TABLE "project_teams" ADD CONSTRAINT "project_teams_project_in_workspace" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."projects"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_teams" ADD CONSTRAINT "project_teams_team_in_workspace" FOREIGN KEY ("workspace_id","team_id") REFERENCES "public"."teams"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_memberships" ADD CONSTRAINT "team_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_memberships" ADD CONSTRAINT "team_memberships_team_in_workspace" FOREIGN KEY ("workspace_id","team_id") REFERENCES "public"."teams"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "teams_one_default_per_workspace" ON "teams" USING btree ("workspace_id") WHERE "teams"."is_default";--> statement-breakpoint
INSERT INTO "teams" ("workspace_id", "slug", "name", "is_default")
SELECT "id", 'managr', 'Managr', true FROM "workspaces";--> statement-breakpoint
UPDATE "projects" AS p SET "lead_team_id" = t."id" FROM "teams" AS t WHERE p."workspace_id" = t."workspace_id" AND t."is_default";--> statement-breakpoint
INSERT INTO "project_teams" ("workspace_id", "project_id", "team_id")
SELECT "workspace_id", "id", "lead_team_id" FROM "projects";--> statement-breakpoint
UPDATE "cycle_schedules" AS c SET "team_id" = t."id" FROM "teams" AS t WHERE c."workspace_id" = t."workspace_id" AND t."is_default";--> statement-breakpoint
UPDATE "cycles" AS c SET "team_id" = t."id" FROM "teams" AS t WHERE c."workspace_id" = t."workspace_id" AND t."is_default";--> statement-breakpoint
UPDATE "issues" AS i SET "team_id" = t."id" FROM "teams" AS t WHERE i."workspace_id" = t."workspace_id" AND t."is_default";--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "lead_team_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cycle_schedules" ADD PRIMARY KEY ("team_id");--> statement-breakpoint
ALTER TABLE "cycles" ALTER COLUMN "team_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ALTER COLUMN "team_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cycle_schedules" ADD CONSTRAINT "cycle_schedules_team_in_workspace" FOREIGN KEY ("workspace_id","team_id") REFERENCES "public"."teams"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycles" ADD CONSTRAINT "cycles_team_in_workspace" FOREIGN KEY ("workspace_id","team_id") REFERENCES "public"."teams"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_team_in_workspace" FOREIGN KEY ("workspace_id","team_id") REFERENCES "public"."teams"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_team_participates_in_project" FOREIGN KEY ("workspace_id","project_id","team_id") REFERENCES "public"."project_teams"("workspace_id","project_id","team_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycles" ADD CONSTRAINT "cycles_workspace_team_id_unique" UNIQUE("workspace_id","team_id","id");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_cycle_in_team" FOREIGN KEY ("workspace_id","team_id","cycle_id") REFERENCES "public"."cycles"("workspace_id","team_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_lead_id_users_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_lead_team_in_workspace" FOREIGN KEY ("workspace_id","lead_team_id") REFERENCES "public"."teams"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cycles_one_active_per_team" ON "cycles" USING btree ("team_id") WHERE "cycles"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "issues_workspace_team_index" ON "issues" USING btree ("workspace_id","team_id");--> statement-breakpoint
ALTER TABLE "cycles" ADD CONSTRAINT "cycles_team_number_unique" UNIQUE("team_id","number");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_ordered_dates" CHECK ("projects"."start_date" <= "projects"."target_date");--> statement-breakpoint
-- This circular reference is deferred so projects and their participating team rows can be written together.
ALTER TABLE "projects" ADD CONSTRAINT "projects_lead_team_participates"
FOREIGN KEY ("workspace_id", "id", "lead_team_id") REFERENCES "project_teams" ("workspace_id", "project_id", "team_id")
DEFERRABLE INITIALLY DEFERRED;
