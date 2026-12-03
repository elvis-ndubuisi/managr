import { and, asc, count, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './db';
import { issues, milestones, projects } from './db/schema';
import { nullableField, parseForm, titleSchema } from './form-input';

const planningSchema = z.object({
	title: titleSchema,
	description: z.string().max(10_000, 'Description must be 10,000 characters or fewer.'),
	targetDate: nullableField(z.iso.date('Enter a valid target date.'))
});

export function readPlanningInput(form: FormData) {
	return parseForm(planningSchema, form);
}

const totals = {
	total: count(issues.id),
	completed: sql<number>`count(${issues.id}) filter (where ${issues.status} = 'done')`.mapWith(Number)
};

function projectSummaries(workspaceId: string, projectId?: string) {
	return db.select({
		id: projects.id, title: projects.title, description: projects.description, targetDate: projects.targetDate, ...totals
	}).from(projects).leftJoin(issues, and(eq(issues.projectId, projects.id), isNull(issues.archivedAt)))
		.where(and(eq(projects.workspaceId, workspaceId), projectId ? eq(projects.id, projectId) : undefined))
		.groupBy(projects.id).orderBy(asc(projects.title));
}

export function listProjects(workspaceId: string) {
	return projectSummaries(workspaceId);
}

export async function getProject(workspaceId: string, projectId: string) {
	const [project] = await projectSummaries(workspaceId, projectId);
	return project;
}

export function listMilestones(workspaceId: string, projectId: string) {
	return db.select({ id: milestones.id, title: milestones.title, description: milestones.description, targetDate: milestones.targetDate, ...totals })
		.from(milestones).leftJoin(issues, and(eq(issues.milestoneId, milestones.id), isNull(issues.archivedAt)))
		.where(and(eq(milestones.workspaceId, workspaceId), eq(milestones.projectId, projectId)))
		.groupBy(milestones.id).orderBy(asc(milestones.targetDate), asc(milestones.createdAt));
}

export function listProjectIssues(workspaceId: string, projectId: string) {
	return db.select({ id: issues.id, title: issues.title, number: issues.number, status: issues.status, milestoneId: issues.milestoneId })
		.from(issues).where(and(eq(issues.workspaceId, workspaceId), eq(issues.projectId, projectId), isNull(issues.archivedAt)))
		.orderBy(desc(issues.number));
}

type PlanningInput = ReturnType<typeof readPlanningInput>;

export async function createProject(workspaceId: string, input: PlanningInput) {
	const [project] = await db.insert(projects).values({ ...input, workspaceId }).returning({ id: projects.id });
	return project.id;
}

export async function updateProject(workspaceId: string, id: string, input: PlanningInput) {
	const [project] = await db.update(projects).set(input).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, id))).returning({ id: projects.id });
	return Boolean(project);
}

export async function saveMilestone(workspaceId: string, projectId: string, id: string | null, input: PlanningInput) {
	if (!id) {
		await db.insert(milestones).values({ ...input, workspaceId, projectId });
		return true;
	}
	const [milestone] = await db.update(milestones).set(input)
		.where(and(eq(milestones.workspaceId, workspaceId), eq(milestones.projectId, projectId), eq(milestones.id, id)))
		.returning({ id: milestones.id });
	return Boolean(milestone);
}
