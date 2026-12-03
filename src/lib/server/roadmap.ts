import { and, asc, count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { initiativeStatuses } from '#lib/features/projects/planning.ts';
import { db } from './db';
import { initiativeProjects, initiatives, projects, user } from './db/schema';
import { InvalidInput, nullableField, parseForm, titleSchema } from './form-input';
import { availableMembers } from './workspace';

const initiativeInput = z.object({
	title: titleSchema,
	description: z.string().max(10_000, 'Description must be 10,000 characters or fewer.'),
	ownerId: nullableField(z.string().max(255)),
	status: z.enum(initiativeStatuses, 'Select an initiative status.'),
	targetDate: nullableField(z.iso.date('Enter a valid target date.'))
});

export function listInitiatives(workspaceId: string) {
	return db.select({
		id: initiatives.id, title: initiatives.title, status: initiatives.status, targetDate: initiatives.targetDate,
		owner: user.name, projectCount: count(initiativeProjects.projectId)
	}).from(initiatives).leftJoin(user, eq(user.id, initiatives.ownerId))
		.leftJoin(initiativeProjects, eq(initiativeProjects.initiativeId, initiatives.id))
		.where(eq(initiatives.workspaceId, workspaceId)).groupBy(initiatives.id, user.name).orderBy(asc(initiatives.title));
}

export async function getInitiative(workspaceId: string, id: string) {
	const [initiative] = await db.select({
		id: initiatives.id, title: initiatives.title, description: initiatives.description, status: initiatives.status,
		targetDate: initiatives.targetDate, ownerId: initiatives.ownerId, owner: user.name
	}).from(initiatives).leftJoin(user, eq(user.id, initiatives.ownerId))
		.where(and(eq(initiatives.workspaceId, workspaceId), eq(initiatives.id, id)));
	return initiative;
}

export async function initiativeProjectIds(workspaceId: string, id: string) {
	const rows = await db.select({ id: initiativeProjects.projectId }).from(initiativeProjects)
		.where(and(eq(initiativeProjects.workspaceId, workspaceId), eq(initiativeProjects.initiativeId, id)));
	return rows.map(({ id }) => id);
}

export async function saveInitiative(workspaceId: string, form: FormData, id?: string) {
	const input = parseForm(initiativeInput, form);
	const current = id ? await getInitiative(workspaceId, id) : null;
	if (id && !current) return null;
	if (input.ownerId && input.ownerId !== current?.ownerId && !(await availableMembers()).some(({ id }) => id === input.ownerId)) {
		throw new InvalidInput('Select an approved coworker as initiative owner.');
	}
	if (id) {
		await db.update(initiatives).set(input).where(and(eq(initiatives.workspaceId, workspaceId), eq(initiatives.id, id)));
		return id;
	}
	const [initiative] = await db.insert(initiatives).values({ workspaceId, ...input }).returning({ id: initiatives.id });
	return initiative.id;
}

export async function changeInitiativeProject(workspaceId: string, initiativeId: string, projectId: string, link: boolean) {
	if (!await getInitiative(workspaceId, initiativeId)) return false;
	if (link) {
		const [project] = await db.select({ id: projects.id }).from(projects)
			.where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)));
		if (!project) throw new InvalidInput('Select an available project.');
		await db.insert(initiativeProjects).values({ workspaceId, initiativeId, projectId }).onConflictDoNothing();
	} else {
		await db.delete(initiativeProjects).where(and(eq(initiativeProjects.workspaceId, workspaceId),
			eq(initiativeProjects.initiativeId, initiativeId), eq(initiativeProjects.projectId, projectId)));
	}
	return true;
}
