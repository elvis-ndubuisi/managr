import { date, foreignKey, pgEnum, pgTable, primaryKey, text, unique, uuid } from 'drizzle-orm/pg-core';
import { initiativeStatuses } from '#lib/features/projects/planning.ts';
import { user } from './auth.schema';
import { projects, workspaces } from './workspace.schema';

export const initiativeStatus = pgEnum('initiative_status', initiativeStatuses);

export const initiatives = pgTable('initiatives', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	title: text().notNull(),
	description: text().notNull().default(''),
	ownerId: text('owner_id').references(() => user.id, { onDelete: 'set null' }),
	status: initiativeStatus().notNull().default('proposed'),
	targetDate: date('target_date')
}, (table) => [unique('initiatives_workspace_id_id_unique').on(table.workspaceId, table.id)]);

export const initiativeProjects = pgTable('initiative_projects', {
	workspaceId: uuid('workspace_id').notNull(),
	initiativeId: uuid('initiative_id').notNull(),
	projectId: uuid('project_id').notNull()
}, (table) => [
	primaryKey({ columns: [table.workspaceId, table.initiativeId, table.projectId] }),
	foreignKey({ name: 'initiative_projects_initiative_in_workspace', columns: [table.workspaceId, table.initiativeId], foreignColumns: [initiatives.workspaceId, initiatives.id] }),
	foreignKey({ name: 'initiative_projects_project_in_workspace', columns: [table.workspaceId, table.projectId], foreignColumns: [projects.workspaceId, projects.id] })
]);
