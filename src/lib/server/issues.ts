import { and, arrayContains, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from './db';
import { cycles, issueActivity, issues, milestones, projects, user, type ActivityChange } from './db/schema';
import { InvalidInput } from './form-input';
import { readIssueInput } from './issue-input';
import { availableMembers } from './workspace';
import { priorityLabels, statusLabels, type IssueStatus } from '#lib/features/issues/issue.ts';
import type { IssueFilters } from '#lib/features/issues/issue-view.ts';
import { lockCycleSchedule, validateCycleAssignment } from './cycles';

type IssueInput = ReturnType<typeof readIssueInput>;

const issueSummary = {
	id: issues.id, number: issues.number, title: issues.title, status: issues.status, priority: issues.priority,
	estimate: issues.estimate, cycleId: issues.cycleId,
	labels: issues.labels, projectId: issues.projectId, milestoneId: issues.milestoneId, assigneeId: issues.assigneeId,
	projectTitle: projects.title, assigneeName: user.name, version: issues.version
};

export function listIssues(workspaceId: string, filters: IssueFilters = {}) {
	return db.select(issueSummary).from(issues).leftJoin(projects, eq(issues.projectId, projects.id))
		.leftJoin(user, eq(issues.assigneeId, user.id)).where(and(
			eq(issues.workspaceId, workspaceId), isNull(issues.archivedAt),
			filters.status ? eq(issues.status, filters.status) : undefined,
			filters.priority ? eq(issues.priority, filters.priority) : undefined,
			filters.project ? eq(issues.projectId, filters.project) : undefined,
			filters.assignee ? eq(issues.assigneeId, filters.assignee) : undefined,
			filters.label ? arrayContains(issues.labels, [filters.label]) : undefined
		))
		.orderBy(desc(issues.number));
}

export type IssueSummary = Awaited<ReturnType<typeof listIssues>>[number];

export async function issueChoices(workspaceId: string) {
	const [members, projectChoices, milestoneChoices, activeCycle] = await Promise.all([
		availableMembers(),
		db.select({ id: projects.id, title: projects.title }).from(projects)
			.where(eq(projects.workspaceId, workspaceId)).orderBy(asc(projects.title)),
		db.select({ id: milestones.id, title: milestones.title, projectId: milestones.projectId }).from(milestones)
			.where(eq(milestones.workspaceId, workspaceId)).orderBy(asc(milestones.title)),
		db.select({ id: cycles.id, number: cycles.number }).from(cycles).where(and(eq(cycles.workspaceId, workspaceId), isNull(cycles.closedAt)))
	]);
	return { members, projects: projectChoices, milestones: milestoneChoices, activeCycle: activeCycle[0] ?? null };
}

export type IssueChoices = Awaited<ReturnType<typeof issueChoices>>;

export async function getIssue(workspaceId: string, id: string) {
	const [issue] = await db.select({ ...issueSummary, cycleNumber: cycles.number, description: issues.description, updatedAt: issues.updatedAt })
		.from(issues).leftJoin(projects, eq(issues.projectId, projects.id)).leftJoin(user, eq(issues.assigneeId, user.id))
		.leftJoin(cycles, eq(issues.cycleId, cycles.id))
		.where(activeIssue(workspaceId, id));
	return issue;
}

function activeIssue(workspaceId: string, id: string) {
	return and(eq(issues.workspaceId, workspaceId), eq(issues.id, id), isNull(issues.archivedAt));
}

async function validateChoices(workspaceId: string, input: IssueInput, currentAssignee?: string | null) {
	const choices = await issueChoices(workspaceId);
	if (input.projectId && !choices.projects.some(({ id }) => id === input.projectId)) {
		throw new InvalidInput('Select an available project.');
	}
	if (input.milestoneId && !choices.milestones.some(({ id, projectId }) => id === input.milestoneId && projectId === input.projectId)) {
		throw new InvalidInput('Select a milestone from the issue’s project.');
	}
	if (input.assigneeId && input.assigneeId !== currentAssignee && !choices.members.some(({ id }) => id === input.assigneeId)) {
		throw new InvalidInput('Select an approved coworker.');
	}
}

export async function createIssue(workspaceId: string, memberId: string, input: IssueInput) {
	await validateChoices(workspaceId, input);
	return db.transaction(async (transaction) => {
		if (input.cycleId) {
			await lockCycleSchedule(transaction, workspaceId);
			await validateCycleAssignment(transaction, workspaceId, input.cycleId);
		}
		const [created] = await transaction.insert(issues).values({ ...input, workspaceId, createdBy: memberId }).returning({ id: issues.id });
		await transaction.insert(issueActivity).values({ workspaceId, issueId: created.id, actorId: memberId, changes: [{ field: 'Issue created' }] });
		return created.id;
	});
}

export class IssueConflict extends Error {}

export async function updateIssue(workspaceId: string, memberId: string, id: string, version: number, input: IssueInput) {
	const current = await getIssue(workspaceId, id);
	if (!current) return false;
	await validateChoices(workspaceId, input, current.assigneeId);
	return writeIssue(workspaceId, memberId, id, version, input);
}

export function moveIssue(workspaceId: string, memberId: string, id: string, version: number, status: IssueStatus) {
	return writeIssue(workspaceId, memberId, id, version, { status });
}

export function archiveIssue(workspaceId: string, memberId: string, id: string, version: number) {
	return writeIssue(workspaceId, memberId, id, version, { archivedAt: new Date() });
}

type IssueFields = Partial<IssueInput> & { archivedAt?: Date };

async function writeIssue(workspaceId: string, memberId: string, id: string, version: number, fields: IssueFields) {
	return db.transaction(async (transaction) => {
		if (fields.cycleId) await lockCycleSchedule(transaction, workspaceId);
		const active = activeIssue(workspaceId, id);
		const [current] = await transaction.select().from(issues).where(active).for('update');
		if (!current) return false;
		if (current.version !== version) throw new IssueConflict('This issue changed. Reload it and try again.');
		if (fields.cycleId !== current.cycleId) await validateCycleAssignment(transaction, workspaceId, fields.cycleId);
		const changes = describeChanges(current, fields);
		if (changes.length) {
			await transaction.update(issues).set({ ...fields, version: sql`${issues.version} + 1`, updatedAt: new Date() }).where(active);
			await transaction.insert(issueActivity).values({ workspaceId, issueId: id, actorId: memberId, changes });
		}
		return true;
	});
}

function describeChanges(issue: typeof issues.$inferSelect, fields: IssueFields): ActivityChange[] {
	const changes: ActivityChange[] = [];
	if (fields.status !== undefined && fields.status !== issue.status) changes.push({ field: 'Status', from: statusLabels[issue.status], to: statusLabels[fields.status] });
	if (fields.priority !== undefined && fields.priority !== issue.priority) changes.push({ field: 'Priority', from: priorityLabels[issue.priority], to: priorityLabels[fields.priority] });
	if (fields.estimate !== undefined && fields.estimate !== issue.estimate) changes.push({ field: 'Estimate', from: issue.estimate?.toString() ?? 'None', to: fields.estimate?.toString() ?? 'None' });
	if (fields.title !== undefined && fields.title !== issue.title) changes.push({ field: 'Title', from: issue.title, to: fields.title });
	if (fields.description !== undefined && fields.description !== issue.description) changes.push({ field: 'Description edited' });
	if (fields.assigneeId !== undefined && fields.assigneeId !== issue.assigneeId) changes.push({ field: 'Assignee changed' });
	if (fields.projectId !== undefined && fields.projectId !== issue.projectId) changes.push({ field: 'Project changed' });
	if (fields.milestoneId !== undefined && fields.milestoneId !== issue.milestoneId) changes.push({ field: 'Milestone changed' });
	if (fields.cycleId !== undefined && fields.cycleId !== issue.cycleId) changes.push({ field: 'Cycle changed' });
	if (fields.labels && fields.labels.join('\0') !== issue.labels.join('\0')) changes.push({ field: 'Labels changed' });
	if (fields.archivedAt) changes.push({ field: 'Issue archived' });
	return changes;
}
