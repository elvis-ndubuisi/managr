import { and, desc, eq, exists, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { updateHealth, type ProgressSnapshot } from '#lib/features/updates/update.ts';
import { db, type DatabaseReader } from './db';
import { initiativeProjects, initiatives, issues, milestones, progressUpdates, projectDocuments, projects, user } from './db/schema';
import { field, InvalidInput, optionalUuidSchema, parseForm, parseInput, titleSchema } from './form-input';

export const updateTargets = z.enum(['project', 'initiative']);
export type UpdateTarget = z.output<typeof updateTargets>;

const longText = z.string().max(20_000);
const updateInput = z.object({
	health: z.enum(updateHealth), summary: longText.min(1, 'Enter an update.'), blockers: longText,
	nextCheckpoint: z.union([z.literal(''), z.iso.date()]).transform((value) => value || null)
});
const documentInput = z.object({ title: titleSchema, body: longText.min(1, 'Enter the document text.') });

export async function updateTarget(workspaceId: string, kind: UpdateTarget, id: string, reader: DatabaseReader = db) {
	const table = kind === 'project' ? projects : initiatives;
	const [row] = await reader.select({ title: table.title }).from(table).where(and(eq(table.workspaceId, workspaceId), eq(table.id, id)));
	return row;
}

function updateScope(kind: UpdateTarget, id: string) {
	return kind === 'project' ? eq(progressUpdates.projectId, id) : eq(progressUpdates.initiativeId, id);
}

export function listUpdates(workspaceId: string, target?: { kind: UpdateTarget; id: string }) {
	return db.select({
		record: progressUpdates, author: user.name, project: projects.title, initiative: initiatives.title, milestone: milestones.title
	}).from(progressUpdates).leftJoin(user, eq(progressUpdates.authorId, user.id)).leftJoin(projects, eq(progressUpdates.projectId, projects.id))
		.leftJoin(initiatives, eq(progressUpdates.initiativeId, initiatives.id)).leftJoin(milestones, eq(progressUpdates.milestoneId, milestones.id))
		.where(and(eq(progressUpdates.workspaceId, workspaceId), target ? updateScope(target.kind, target.id) : undefined))
		.orderBy(desc(progressUpdates.publishedAt)).limit(50);
}

export function updateMilestones(workspaceId: string, kind: UpdateTarget, id: string, reader: DatabaseReader = db) {
	const scope = kind === 'project' ? eq(milestones.projectId, id) : exists(reader.select({ projectId: initiativeProjects.projectId })
		.from(initiativeProjects).where(and(eq(initiativeProjects.workspaceId, workspaceId), eq(initiativeProjects.initiativeId, id),
			eq(initiativeProjects.projectId, milestones.projectId))));
	return reader.select({ id: milestones.id, title: milestones.title, projectId: milestones.projectId, project: projects.title })
		.from(milestones).innerJoin(projects, eq(milestones.projectId, projects.id))
		.where(and(eq(milestones.workspaceId, workspaceId), scope)).orderBy(projects.title, milestones.title);
}

export function listProjectDocuments(workspaceId: string, projectId: string) {
	return db.select().from(projectDocuments).where(and(eq(projectDocuments.workspaceId, workspaceId), eq(projectDocuments.projectId, projectId)))
		.orderBy(desc(projectDocuments.updatedAt)).limit(100);
}

export async function saveProgressUpdate(workspaceId: string, authorId: string, kind: UpdateTarget, targetId: string, form: FormData) {
	const input = parseForm(updateInput, form);
	const id = parseInput(optionalUuidSchema, field(form, 'id'));
	return db.transaction(async (transaction) => {
		if (!await updateTarget(workspaceId, kind, targetId, transaction)) throw new InvalidInput('This record is unavailable.');
		if (id) {
			const [edited] = await transaction.update(progressUpdates).set({ ...input, editedAt: new Date() })
				.where(and(eq(progressUpdates.workspaceId, workspaceId), updateScope(kind, targetId), eq(progressUpdates.authorId, authorId), eq(progressUpdates.id, id)))
				.returning({ id: progressUpdates.id });
			if (!edited) throw new InvalidInput('Only the author can edit this update.');
			return;
		}
		const projectScope = kind === 'project' ? eq(issues.projectId, targetId) : exists(
			transaction.select({ id: initiativeProjects.projectId }).from(initiativeProjects).where(and(
				eq(initiativeProjects.workspaceId, workspaceId), eq(initiativeProjects.initiativeId, targetId), eq(initiativeProjects.projectId, issues.projectId)
			))
		);
		const [snapshot] = await transaction.select({
			total: sql<number>`count(*)::int`,
			completed: sql<number>`count(*) filter (where ${issues.status} = 'done')::int`,
			estimated: sql<number>`coalesce(sum(${issues.estimate}), 0)::int`,
			completedEstimate: sql<number>`coalesce(sum(${issues.estimate}) filter (where ${issues.status} = 'done'), 0)::int`
		} satisfies { [Field in keyof ProgressSnapshot]: ReturnType<typeof sql<number>> }).from(issues)
			.where(and(eq(issues.workspaceId, workspaceId), isNull(issues.archivedAt), projectScope));
		const milestoneId = parseInput(optionalUuidSchema, field(form, 'milestoneId'));
		const milestone = milestoneId ? (await updateMilestones(workspaceId, kind, targetId, transaction)).find(({ id }) => id === milestoneId) : undefined;
		if (milestoneId && !milestone) throw new InvalidInput('Select an available milestone.');
		await transaction.insert(progressUpdates).values({
			...input, workspaceId, authorId, snapshot, milestoneId, milestoneProjectId: milestone?.projectId,
			...(kind === 'project' ? { projectId: targetId } : { initiativeId: targetId })
		});
	});
}

export async function saveProjectDocument(workspaceId: string, authorId: string, projectId: string, form: FormData) {
	const input = parseForm(documentInput, form);
	const id = parseInput(optionalUuidSchema, field(form, 'id'));
	if (!await updateTarget(workspaceId, 'project', projectId)) throw new InvalidInput('Project not found.');
	if (!id) {
		await db.insert(projectDocuments).values({ ...input, workspaceId, projectId, authorId });
		return;
	}
	const [edited] = await db.update(projectDocuments).set({ ...input, updatedAt: new Date() }).where(and(
		eq(projectDocuments.workspaceId, workspaceId), eq(projectDocuments.projectId, projectId), eq(projectDocuments.authorId, authorId),
		eq(projectDocuments.id, id)
	)).returning({ id: projectDocuments.id });
	if (!edited) throw new InvalidInput('Only the author can edit this document.');
}
