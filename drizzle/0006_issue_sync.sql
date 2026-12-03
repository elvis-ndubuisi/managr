CREATE TABLE "issue_mutation_receipts" (
	"workspace_id" uuid NOT NULL,
	"member_id" text NOT NULL,
	"mutation_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issue_mutation_receipts_workspace_id_member_id_mutation_id_pk" PRIMARY KEY("workspace_id","member_id","mutation_id")
);
--> statement-breakpoint
CREATE TABLE "workspace_sync_events" (
	"workspace_id" uuid NOT NULL,
	"cursor" bigint NOT NULL,
	"kind" text NOT NULL,
	"issue_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_sync_events_workspace_id_cursor_pk" PRIMARY KEY("workspace_id","cursor")
);
--> statement-breakpoint
CREATE TABLE "workspace_sync_heads" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"cursor" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "issue_mutation_receipts" ADD CONSTRAINT "issue_mutation_receipts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_mutation_receipts" ADD CONSTRAINT "issue_mutation_receipts_member_id_users_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_sync_events" ADD CONSTRAINT "workspace_sync_events_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_sync_heads" ADD CONSTRAINT "workspace_sync_heads_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspace_sync_events_retention" ON "workspace_sync_events" USING btree ("workspace_id","created_at");
--> statement-breakpoint
CREATE FUNCTION append_workspace_sync_event(target_workspace uuid, event_kind text, target_issue uuid) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE next_cursor bigint;
BEGIN
	INSERT INTO workspace_sync_heads (workspace_id, cursor) VALUES (target_workspace, 1)
	ON CONFLICT (workspace_id) DO UPDATE SET cursor = workspace_sync_heads.cursor + 1
	RETURNING cursor INTO next_cursor;
	INSERT INTO workspace_sync_events (workspace_id, cursor, kind, issue_id)
	VALUES (target_workspace, next_cursor, event_kind, target_issue);
END
$$;
--> statement-breakpoint
CREATE FUNCTION record_workspace_sync_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE row_data jsonb;
DECLARE target_workspace uuid;
BEGIN
	IF TG_OP = 'DELETE' THEN row_data := to_jsonb(OLD); ELSE row_data := to_jsonb(NEW); END IF;
	target_workspace := (row_data ->> 'workspace_id')::uuid;
	CASE TG_TABLE_NAME
	WHEN 'issues' THEN
		PERFORM append_workspace_sync_event(target_workspace, 'issue', (row_data ->> 'id')::uuid);
	WHEN 'issue_comments' THEN
		PERFORM append_workspace_sync_event(target_workspace, 'detail', (row_data ->> 'issue_id')::uuid);
	WHEN 'issue_relations' THEN
		PERFORM append_workspace_sync_event(target_workspace, 'detail', (row_data ->> 'source_id')::uuid);
		PERFORM append_workspace_sync_event(target_workspace, 'detail', (row_data ->> 'target_id')::uuid);
	ELSE
		PERFORM append_workspace_sync_event(target_workspace, 'lookups', NULL);
	END CASE;
	RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER sync_issues AFTER INSERT OR UPDATE OR DELETE ON issues
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION record_workspace_sync_change();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER sync_comments AFTER INSERT OR UPDATE OR DELETE ON issue_comments
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION record_workspace_sync_change();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER sync_relations AFTER INSERT OR UPDATE OR DELETE ON issue_relations
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION record_workspace_sync_change();
--> statement-breakpoint
DO $$
DECLARE target text;
BEGIN
	FOREACH target IN ARRAY ARRAY['projects', 'project_teams', 'teams', 'milestones', 'cycles']
	LOOP
		EXECUTE format('CREATE CONSTRAINT TRIGGER sync_lookups AFTER INSERT OR UPDATE OR DELETE ON %I
			DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION record_workspace_sync_change()', target);
	END LOOP;
END
$$;
