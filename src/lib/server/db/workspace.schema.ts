import { sql } from 'drizzle-orm';
import { check, date, foreignKey, index, integer, pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { issuePriorities, issueStatuses } from '#lib/features/issues/issue.ts';
import { user } from './auth.schema';

export const issueStatus = pgEnum('issue_status', issueStatuses);
export const issuePriority = pgEnum('issue_priority', issuePriorities);

export const workspaces = pgTable('workspaces', {
	id: uuid().defaultRandom().primaryKey(),
	slug: text().notNull().unique(),
	name: text().notNull()
});

export const projects = pgTable('projects', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	title: text().notNull(),
	description: text().notNull().default(''),
	targetDate: date('target_date'),
	createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
}, (table) => [unique('projects_workspace_id_id_unique').on(table.workspaceId, table.id)]);

export const milestones = pgTable('milestones', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull(),
	projectId: uuid('project_id').notNull(),
	title: text().notNull(),
	description: text().notNull().default(''),
	targetDate: date('target_date'),
	createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
}, (table) => [
	foreignKey({ name: 'milestones_project_in_workspace', columns: [table.workspaceId, table.projectId], foreignColumns: [projects.workspaceId, projects.id] }),
	unique('milestones_workspace_project_id_unique').on(table.workspaceId, table.projectId, table.id)
]);

export const cycleSchedules = pgTable('cycle_schedules', {
	workspaceId: uuid('workspace_id').primaryKey().references(() => workspaces.id),
	cadenceDays: integer('cadence_days').notNull()
}, (table) => [check('cycle_schedules_cadence_valid', sql`${table.cadenceDays} in (7, 14, 21, 28)`)]);

export const cycles = pgTable('cycles', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	number: integer().notNull(),
	startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
	endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
	closedAt: timestamp('closed_at', { withTimezone: true })
}, (table) => [
	unique('cycles_workspace_id_id_unique').on(table.workspaceId, table.id),
	unique('cycles_workspace_number_unique').on(table.workspaceId, table.number),
	uniqueIndex('cycles_one_active_per_workspace').on(table.workspaceId).where(sql`${table.closedAt} is null`),
	check('cycles_end_follows_start', sql`${table.endsAt} > ${table.startsAt}`)
]);

export const issues = pgTable('issues', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	number: integer('number').generatedAlwaysAsIdentity(),
	title: text().notNull(),
	description: text().notNull().default(''),
	status: issueStatus().notNull().default('backlog'),
	priority: issuePriority().notNull().default('none'),
	estimate: integer(),
	labels: text().array().notNull().default(sql`ARRAY[]::text[]`),
	assigneeId: text('assignee_id').references(() => user.id, { onDelete: 'set null' }),
	projectId: uuid('project_id'),
	milestoneId: uuid('milestone_id'),
	cycleId: uuid('cycle_id'),
	version: integer().notNull().default(1),
	createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
	createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
	archivedAt: timestamp('archived_at', { withTimezone: true })
}, (table) => [
	unique('issues_workspace_number_unique').on(table.workspaceId, table.number),
	unique('issues_workspace_id_id_unique').on(table.workspaceId, table.id),
	index('issues_workspace_project_index').on(table.workspaceId, table.projectId),
	index('issues_workspace_cycle_index').on(table.workspaceId, table.cycleId),
	check('issues_milestone_requires_project', sql`${table.milestoneId} is null or ${table.projectId} is not null`),
	check('issues_estimate_range', sql`${table.estimate} between 1 and 100`),
	foreignKey({ name: 'issues_project_in_workspace', columns: [table.workspaceId, table.projectId], foreignColumns: [projects.workspaceId, projects.id] }),
	foreignKey({ name: 'issues_cycle_in_workspace', columns: [table.workspaceId, table.cycleId], foreignColumns: [cycles.workspaceId, cycles.id] }),
	foreignKey({ name: 'issues_milestone_in_project', columns: [table.workspaceId, table.projectId, table.milestoneId], foreignColumns: [milestones.workspaceId, milestones.projectId, milestones.id] })
]);
