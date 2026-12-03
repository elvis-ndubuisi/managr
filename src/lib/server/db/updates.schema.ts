import { sql } from 'drizzle-orm';
import { check, date, foreignKey, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { updateHealth, type ProgressSnapshot } from '#lib/features/updates/update.ts';
import { user } from './auth.schema';
import { initiatives } from './roadmap.schema';
import { cycles, milestones, projects } from './workspace.schema';

export const projectHealth = pgEnum('update_health', updateHealth);

export const projectDocuments = pgTable('project_documents', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull(),
	projectId: uuid('project_id').notNull(),
	authorId: text('author_id').references(() => user.id, { onDelete: 'set null' }),
	title: text().notNull(),
	body: text().notNull(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
}, (table) => [
	index('project_documents_project').on(table.workspaceId, table.projectId),
	foreignKey({ name: 'project_documents_project_in_workspace', columns: [table.workspaceId, table.projectId], foreignColumns: [projects.workspaceId, projects.id] })
]);

export const progressUpdates = pgTable('progress_updates', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull(),
	projectId: uuid('project_id'),
	initiativeId: uuid('initiative_id'),
	milestoneProjectId: uuid('milestone_project_id'),
	milestoneId: uuid('milestone_id'),
	authorId: text('author_id').references(() => user.id, { onDelete: 'set null' }),
	health: projectHealth().notNull(),
	summary: text().notNull(),
	blockers: text().notNull(),
	nextCheckpoint: date('next_checkpoint'),
	snapshot: jsonb().$type<ProgressSnapshot>().notNull(),
	publishedAt: timestamp('published_at', { withTimezone: true }).defaultNow().notNull(),
	editedAt: timestamp('edited_at', { withTimezone: true })
}, (table) => [
	index('progress_updates_chronology').on(table.workspaceId, table.publishedAt),
	foreignKey({ name: 'progress_updates_project_in_workspace', columns: [table.workspaceId, table.projectId], foreignColumns: [projects.workspaceId, projects.id] }),
	foreignKey({ name: 'progress_updates_initiative_in_workspace', columns: [table.workspaceId, table.initiativeId], foreignColumns: [initiatives.workspaceId, initiatives.id] }),
	foreignKey({ name: 'progress_updates_milestone_in_workspace', columns: [table.workspaceId, table.milestoneProjectId, table.milestoneId],
		foreignColumns: [milestones.workspaceId, milestones.projectId, milestones.id] }),
	check('progress_updates_milestone_scope', sql`(${table.milestoneId} is null) = (${table.milestoneProjectId} is null)`),
	check('progress_updates_has_owner', sql`(${table.projectId} is not null) <> (${table.initiativeId} is not null)`)
]);

export const cycleReports = pgTable('cycle_reports', {
	cycleId: uuid('cycle_id').primaryKey(),
	workspaceId: uuid('workspace_id').notNull(),
	teamId: uuid('team_id').notNull(),
	completed: integer().notNull(),
	rolledOver: integer('rolled_over').notNull(),
	completedEstimate: integer('completed_estimate').notNull(),
	rolledOverEstimate: integer('rolled_over_estimate').notNull()
}, (table) => [
	foreignKey({ name: 'cycle_reports_cycle_in_team', columns: [table.workspaceId, table.teamId, table.cycleId],
		foreignColumns: [cycles.workspaceId, cycles.teamId, cycles.id] })
]);
