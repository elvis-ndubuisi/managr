import { bigint, index, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { user } from './auth.schema';
import { workspaces } from './workspace.schema';

export const syncHeads = pgTable('workspace_sync_heads', {
	workspaceId: uuid('workspace_id').primaryKey().references(() => workspaces.id, { onDelete: 'cascade' }),
	cursor: bigint({ mode: 'bigint' }).notNull()
});

export const syncEvents = pgTable('workspace_sync_events', {
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
	cursor: bigint({ mode: 'bigint' }).notNull(),
	kind: text().$type<'issue' | 'detail' | 'lookups'>().notNull(),
	issueId: uuid('issue_id'),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, (table) => [
	primaryKey({ columns: [table.workspaceId, table.cursor] }),
	index('workspace_sync_events_retention').on(table.workspaceId, table.createdAt)
]);

export const issueMutationReceipts = pgTable('issue_mutation_receipts', {
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id, { onDelete: 'cascade' }),
	memberId: text('member_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
	mutationId: uuid('mutation_id').notNull(),
	fingerprint: text().notNull(),
	result: jsonb().$type<{ outcome: 'applied' | 'conflict' | 'invalid'; message?: string; appliedVersion?: number }>(),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, (table) => [primaryKey({ columns: [table.workspaceId, table.memberId, table.mutationId] })]);
