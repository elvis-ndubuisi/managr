import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, index, pgEnum, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { requestOutcomes, requestTypes } from '#lib/features/intake/request.ts';
import { user } from './auth.schema';
import { issues, teams, workspaces } from './workspace.schema';

export const requestType = pgEnum('request_type', requestTypes);
export const requestOutcome = pgEnum('request_outcome', requestOutcomes);

export const requests = pgTable('requests', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	teamId: uuid('team_id').notNull(),
	type: requestType().notNull(),
	title: text().notNull(),
	context: text().notNull().default(''),
	sourceUrl: text('source_url'),
	customer: text(),
	reporterId: text('reporter_id').references(() => user.id, { onDelete: 'set null' }),
	outcome: requestOutcome().notNull().default('new'),
	issueId: uuid('issue_id'),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, (table) => [
	unique('requests_workspace_id_unique').on(table.workspaceId, table.id),
	index('requests_scope').on(table.workspaceId, table.teamId, table.outcome, table.updatedAt),
	index('requests_issue').on(table.workspaceId, table.issueId),
	foreignKey({ name: 'requests_team_in_workspace', columns: [table.workspaceId, table.teamId], foreignColumns: [teams.workspaceId, teams.id] }),
	foreignKey({ name: 'requests_issue_in_workspace', columns: [table.workspaceId, table.issueId], foreignColumns: [issues.workspaceId, issues.id] }),
	check('requests_decision_link', sql`(${table.outcome} in ('accepted', 'duplicate')) = (${table.issueId} is not null)`)
]);

export const requestActivity = pgTable('request_activity', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull(),
	requestId: uuid('request_id').notNull(),
	actorId: text('actor_id').references(() => user.id, { onDelete: 'set null' }),
	action: text().$type<'submitted' | 'rerouted' | 'information_added' | 'needs_information' | 'accepted' | 'duplicate' | 'declined'>().notNull(),
	message: text(),
	createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
}, (table) => [
	index('request_activity_timeline').on(table.workspaceId, table.requestId, table.createdAt),
	foreignKey({ name: 'request_activity_request_in_workspace', columns: [table.workspaceId, table.requestId], foreignColumns: [requests.workspaceId, requests.id] })
]);

export const inboxItems = pgTable('inbox_items', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	recipientId: text('recipient_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
	eventId: uuid('event_id').notNull(),
	kind: text().$type<'assignment' | 'reply' | 'request_decision'>().notNull(),
	issueId: uuid('issue_id'),
	requestId: uuid('request_id'),
	read: boolean().notNull().default(false),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, (table) => [
	unique('inbox_event_recipient_unique').on(table.workspaceId, table.eventId, table.recipientId),
	index('inbox_recipient_timeline').on(table.workspaceId, table.recipientId, table.createdAt),
	foreignKey({ name: 'inbox_issue_in_workspace', columns: [table.workspaceId, table.issueId], foreignColumns: [issues.workspaceId, issues.id] }),
	foreignKey({ name: 'inbox_request_in_workspace', columns: [table.workspaceId, table.requestId], foreignColumns: [requests.workspaceId, requests.id] }),
	check('inbox_has_target', sql`(${table.issueId} is not null) <> (${table.requestId} is not null)`)
]);
