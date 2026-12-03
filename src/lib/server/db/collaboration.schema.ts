import { check, foreignKey, index, jsonb, pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { user } from './auth.schema';
import { issues, teams, workspaces } from './workspace.schema';
import type { IssueFilters, IssueView, ViewVisibility } from '#lib/features/issues/issue-view.ts';

export const issueComments = pgTable('issue_comments', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull(),
	issueId: uuid('issue_id').notNull(),
	parentId: uuid('parent_id'),
	authorId: text('author_id').references(() => user.id, { onDelete: 'set null' }),
	body: text().notNull(),
	createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
}, (table) => [
	unique('issue_comments_workspace_issue_id_unique').on(table.workspaceId, table.issueId, table.id),
	check('issue_comments_parent_is_distinct', sql`${table.parentId} <> ${table.id}`),
	foreignKey({ name: 'issue_comments_issue_in_workspace', columns: [table.workspaceId, table.issueId], foreignColumns: [issues.workspaceId, issues.id] }),
	foreignKey({ name: 'issue_comments_parent_in_issue', columns: [table.workspaceId, table.issueId, table.parentId], foreignColumns: [table.workspaceId, table.issueId, table.id] })
]);

export type ActivityChange = { field: string; from?: string; to?: string };

export const issueActivity = pgTable('issue_activity', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull(),
	issueId: uuid('issue_id').notNull(),
	actorId: text('actor_id').references(() => user.id, { onDelete: 'set null' }),
	changes: jsonb().$type<ActivityChange[]>().notNull(),
	createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
}, (table) => [
	index('issue_activity_issue_created_at_index').on(table.issueId, table.createdAt),
	foreignKey({ name: 'issue_activity_issue_in_workspace', columns: [table.workspaceId, table.issueId], foreignColumns: [issues.workspaceId, issues.id] })
]);

export const relationKind = pgEnum('issue_relation_kind', ['parent', 'blocks', 'duplicates']);

export const issueRelations = pgTable('issue_relations', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull(),
	sourceId: uuid('source_id').notNull(),
	targetId: uuid('target_id').notNull(),
	kind: relationKind().notNull()
}, (table) => [
	unique('issue_relations_unique').on(table.workspaceId, table.kind, table.sourceId, table.targetId),
	uniqueIndex('issue_relations_one_parent').on(table.workspaceId, table.sourceId).where(sql`${table.kind} = 'parent'`),
	index('issue_relations_target_index').on(table.workspaceId, table.targetId),
	check('issue_relations_endpoints_distinct', sql`${table.sourceId} <> ${table.targetId}`),
	foreignKey({ name: 'issue_relations_source_in_workspace', columns: [table.workspaceId, table.sourceId], foreignColumns: [issues.workspaceId, issues.id] }),
	foreignKey({ name: 'issue_relations_target_in_workspace', columns: [table.workspaceId, table.targetId], foreignColumns: [issues.workspaceId, issues.id] })
]);

export const issueViews = pgTable('issue_views', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	ownerId: text('owner_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
	title: text().notNull(),
	view: text().$type<IssueView>().notNull(),
	filters: jsonb().$type<IssueFilters>().notNull(),
	visibility: text().$type<ViewVisibility>().notNull().default('personal'),
	teamId: uuid('team_id')
}, (table) => [
	unique('issue_views_owner_title_unique').on(table.workspaceId, table.ownerId, table.title),
	foreignKey({ name: 'issue_views_team_in_workspace', columns: [table.workspaceId, table.teamId], foreignColumns: [teams.workspaceId, teams.id] }),
	check('issue_views_visibility_scope', sql`(${table.visibility} = 'team' and ${table.teamId} is not null) or (${table.visibility} in ('personal', 'workspace') and ${table.teamId} is null)`),
	check('issue_views_valid_view', sql`${table.view} in ('list', 'board')`)
]);
