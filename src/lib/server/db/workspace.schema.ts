import { sql } from 'drizzle-orm';
import { check, date, boolean, foreignKey, index, integer, pgEnum, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { issuePriorities, issueStatuses } from '#lib/features/issues/issue.ts';
import { projectStatuses } from '#lib/features/projects/planning.ts';
import { user } from './auth.schema';

export const issueStatus = pgEnum('issue_status', issueStatuses);
export const issuePriority = pgEnum('issue_priority', issuePriorities);

export const workspaces = pgTable('workspaces', {
	id: uuid().defaultRandom().primaryKey(),
	slug: text().notNull().unique(),
	name: text().notNull()
});

export const teams = pgTable('teams', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	slug: text().notNull(),
	name: text().notNull(),
	isDefault: boolean('is_default').notNull().default(false)
}, (table) => [
	unique('teams_workspace_id_id_unique').on(table.workspaceId, table.id),
	unique('teams_workspace_slug_unique').on(table.workspaceId, table.slug),
	uniqueIndex('teams_one_default_per_workspace').on(table.workspaceId).where(sql`${table.isDefault}`)
]);

export const teamMemberships = pgTable('team_memberships', {
	workspaceId: uuid('workspace_id').notNull(),
	teamId: uuid('team_id').notNull(),
	userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' })
}, (table) => [
	primaryKey({ columns: [table.teamId, table.userId] }),
	foreignKey({ name: 'team_memberships_team_in_workspace', columns: [table.workspaceId, table.teamId], foreignColumns: [teams.workspaceId, teams.id] })
]);

export const projectStatus = pgEnum('project_status', projectStatuses);

export const projects = pgTable('projects', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	title: text().notNull(),
	description: text().notNull().default(''),
	startDate: date('start_date'),
	targetDate: date('target_date'),
	status: projectStatus().notNull().default('planned'),
	leadTeamId: uuid('lead_team_id').notNull(),
	leadId: text('lead_id').references(() => user.id, { onDelete: 'set null' }),
	createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
}, (table) => [
	unique('projects_workspace_id_id_unique').on(table.workspaceId, table.id),
	foreignKey({ name: 'projects_lead_team_in_workspace', columns: [table.workspaceId, table.leadTeamId], foreignColumns: [teams.workspaceId, teams.id] }),
	check('projects_ordered_dates', sql`${table.startDate} <= ${table.targetDate}`)
]);

// The team migration adds the deferred projects_lead_team_participates foreign key.
export const projectTeams = pgTable('project_teams', {
	workspaceId: uuid('workspace_id').notNull(),
	projectId: uuid('project_id').notNull(),
	teamId: uuid('team_id').notNull()
}, (table) => [
	primaryKey({ columns: [table.workspaceId, table.projectId, table.teamId] }),
	foreignKey({ name: 'project_teams_project_in_workspace', columns: [table.workspaceId, table.projectId], foreignColumns: [projects.workspaceId, projects.id] }),
	foreignKey({ name: 'project_teams_team_in_workspace', columns: [table.workspaceId, table.teamId], foreignColumns: [teams.workspaceId, teams.id] })
]);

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
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	teamId: uuid('team_id').primaryKey(),
	cadenceDays: integer('cadence_days').notNull()
}, (table) => [
	foreignKey({ name: 'cycle_schedules_team_in_workspace', columns: [table.workspaceId, table.teamId], foreignColumns: [teams.workspaceId, teams.id] }),
	check('cycle_schedules_cadence_valid', sql`${table.cadenceDays} in (7, 14, 21, 28)`)
]);

export const cycles = pgTable('cycles', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	teamId: uuid('team_id').notNull(),
	number: integer().notNull(),
	startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
	endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
	closedAt: timestamp('closed_at', { withTimezone: true })
}, (table) => [
	unique('cycles_workspace_team_id_unique').on(table.workspaceId, table.teamId, table.id),
	unique('cycles_team_number_unique').on(table.teamId, table.number),
	foreignKey({ name: 'cycles_team_in_workspace', columns: [table.workspaceId, table.teamId], foreignColumns: [teams.workspaceId, teams.id] }),
	uniqueIndex('cycles_one_active_per_team').on(table.teamId).where(sql`${table.closedAt} is null`),
	check('cycles_end_follows_start', sql`${table.endsAt} > ${table.startsAt}`)
]);

export const issues = pgTable('issues', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	teamId: uuid('team_id').notNull(),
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
	index('issues_workspace_team_index').on(table.workspaceId, table.teamId),
	foreignKey({ name: 'issues_team_in_workspace', columns: [table.workspaceId, table.teamId], foreignColumns: [teams.workspaceId, teams.id] }),
	foreignKey({ name: 'issues_team_participates_in_project', columns: [table.workspaceId, table.projectId, table.teamId], foreignColumns: [projectTeams.workspaceId, projectTeams.projectId, projectTeams.teamId] }),
	foreignKey({ name: 'issues_cycle_in_team', columns: [table.workspaceId, table.teamId, table.cycleId], foreignColumns: [cycles.workspaceId, cycles.teamId, cycles.id] }),
	foreignKey({ name: 'issues_milestone_in_project', columns: [table.workspaceId, table.projectId, table.milestoneId], foreignColumns: [milestones.workspaceId, milestones.projectId, milestones.id] })
]);
