import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './db';
import { issues, milestones, projects, projectTeams, teams, user } from './db/schema';
import { field, InvalidInput, nullableField, optionalUuidSchema, parseForm, parseInput, titleSchema } from './form-input';

import { projectStatuses } from '#lib/features/projects/planning.ts';
import { availableMembers } from './workspace';
import { listTeams, teamIdSchema } from './teams';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function lockProjectTeams(transaction: Transaction, workspaceId: string) {
	await transaction.execute(sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId}, 3))`);
}

const planningSchema = z.object({
	title: titleSchema,
	description: z.string().max(10_000, 'Description must be 10,000 characters or fewer.'),
	targetDate: nullableField(z.iso.date('Enter a valid target date.'))
});

export function readPlanningInput(form: FormData) {
	return parseForm(planningSchema, form);
}

const projectSchema = planningSchema.extend({
	startDate: nullableField(z.iso.date('Enter a valid start date.')),
	status: z.enum(projectStatuses, 'Select a project status.'),
	leadTeamId: optionalUuidSchema,
	leadId: nullableField(z.string().max(255))
}).refine(({ startDate, targetDate }) => !startDate || !targetDate || startDate <= targetDate, {
	path: ['targetDate'], message: 'The target date must be on or after the start date.'
});

export function readProjectInput(form: FormData) {
	if (!field(form, 'status')) form.set('status', 'planned');
	return {
		...parseForm(projectSchema, form),
		contributors: [...new Set(parseInput(z.array(teamIdSchema), form.getAll('teamIds')))]
	};
}

const totals = {
	total: count(issues.id),
	completed: sql<number>`count(${issues.id}) filter (where ${issues.status} = 'done')`.mapWith(Number)
};

function projectSummaries(workspaceId: string, projectId?: string) {
	return db.select({
		id: projects.id, title: projects.title, description: projects.description, targetDate: projects.targetDate, startDate: projects.startDate, status: projects.status,
		leadId: projects.leadId, leadName: user.name, leadTeamId: projects.leadTeamId, leadTeamName: teams.name, ...totals
	}).from(projects).innerJoin(teams, eq(teams.id, projects.leadTeamId)).leftJoin(user, eq(user.id, projects.leadId)).leftJoin(issues, and(eq(issues.projectId, projects.id), isNull(issues.archivedAt)))
		.where(and(eq(projects.workspaceId, workspaceId), projectId ? eq(projects.id, projectId) : undefined))
		.groupBy(projects.id, teams.name, user.name).orderBy(asc(projects.title));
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

export function listProjectIssues(workspaceId: string, projectId: string, teamId?: string) {
	return db.select({ id: issues.id, title: issues.title, number: issues.number, status: issues.status, milestoneId: issues.milestoneId, teamId: issues.teamId })
		.from(issues).where(and(eq(issues.workspaceId, workspaceId), eq(issues.projectId, projectId), teamId ? eq(issues.teamId, teamId) : undefined, isNull(issues.archivedAt)))
		.orderBy(desc(issues.number));
}

type PlanningInput = ReturnType<typeof readPlanningInput>;

type ProjectInput = ReturnType<typeof readProjectInput>;

export async function projectFormChoices(workspaceId: string) {
	const [teams, members] = await Promise.all([listTeams(workspaceId), availableMembers()]);
	return { teams, members };
}

export function participatingTeams(workspaceId: string, projectId: string) {
	return db.select({ id: teams.id, name: teams.name }).from(projectTeams).innerJoin(teams, eq(teams.id, projectTeams.teamId))
		.where(and(eq(projectTeams.workspaceId, workspaceId), eq(projectTeams.projectId, projectId))).orderBy(asc(teams.name));
}

export function datedMilestones(workspaceId: string) {
	return db.select({ id: milestones.id, projectId: milestones.projectId, title: milestones.title, targetDate: milestones.targetDate })
		.from(milestones).where(and(eq(milestones.workspaceId, workspaceId), sql`${milestones.targetDate} is not null`))
		.orderBy(asc(milestones.targetDate), asc(milestones.title));
}

export async function saveProject(workspaceId: string, id: string | null, input: ProjectInput) {
	const { teams, members } = await projectFormChoices(workspaceId);
	return db.transaction(async (transaction) => {
		await lockProjectTeams(transaction, workspaceId);
		const [current] = id ? await transaction.select().from(projects)
			.where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, id))) : [];
		if (id && !current) return null;
		const { contributors, ...fields } = input;
		const leadTeamId = input.leadTeamId ?? current?.leadTeamId ?? teams.find(({ isDefault }) => isDefault)?.id;
		if (!leadTeamId) throw new InvalidInput('Select a lead team.');
		const teamIds = new Set([leadTeamId, ...contributors]);
		if ([...teamIds].some((teamId) => !teams.some(({ id }) => id === teamId))) throw new InvalidInput('Select teams from this workspace.');
		if (input.leadId && input.leadId !== current?.leadId && !members.some(({ id }) => id === input.leadId)) {
			throw new InvalidInput('Select an approved coworker as project lead.');
		}
		const values = { ...fields, leadTeamId };
		if (current) {
			const old = await transaction.select({ id: projectTeams.teamId }).from(projectTeams)
				.where(and(eq(projectTeams.workspaceId, workspaceId), eq(projectTeams.projectId, current.id)));
			const removed = old.map(({ id }) => id).filter((id) => !teamIds.has(id));
			if (removed.length) {
				const [linked] = await transaction.select({ id: issues.id }).from(issues)
					.where(and(eq(issues.workspaceId, workspaceId), eq(issues.projectId, current.id), inArray(issues.teamId, removed))).limit(1);
				if (linked) throw new InvalidInput('This team still has issues in the project, including any archived issues.');
				await transaction.delete(projectTeams).where(and(eq(projectTeams.workspaceId, workspaceId),
					eq(projectTeams.projectId, current.id), inArray(projectTeams.teamId, removed)));
			}
			await transaction.update(projects).set(values).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, current.id)));
		}
		const projectId = current?.id ?? (await transaction.insert(projects).values({ workspaceId, ...values }).returning({ id: projects.id }))[0].id;
		await transaction.insert(projectTeams).values([...teamIds].map((teamId) => ({ workspaceId, projectId, teamId }))).onConflictDoNothing();
		return projectId;
	});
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
