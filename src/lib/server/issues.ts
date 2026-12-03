import { randomUUID } from 'node:crypto';
import { and, arrayContains, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db, type DatabaseReader, type Transaction } from './db';
import { cycles, issueActivity, issueRelations, issues, milestones, projects, projectTeams, teams, user, type ActivityChange } from './db/schema';
import { notifyInbox } from './inbox';
import { InvalidInput } from './form-input';
import { readIssueInput, type readIssueSubmission } from './issue-input';
import { lockProjectTeams } from './projects';
import { listTeams } from './teams';
import { availableMembers } from './workspace';
import { priorityLabels, statusLabels, type IssueStatus } from '#lib/features/issues/issue.ts';
import type { IssueFilters } from '#lib/features/issues/issue-view.ts';
import { lockCycleSchedule, validateCycleAssignment } from './cycles';

type IssueInput = ReturnType<typeof readIssueInput>;

const issueSummary = {
	id: issues.id, number: issues.number, title: issues.title, status: issues.status, priority: issues.priority,
	estimate: issues.estimate, cycleId: issues.cycleId, teamId: issues.teamId, teamName: teams.name,
	labels: issues.labels, projectId: issues.projectId, milestoneId: issues.milestoneId, assigneeId: issues.assigneeId,
	projectTitle: projects.title, assigneeName: user.name, version: issues.version
};

export function listIssues(workspaceId: string, memberId: string, filters: IssueFilters, reader: DatabaseReader = db, ids?: string[]) {
	return reader.select(issueSummary).from(issues).innerJoin(teams, eq(issues.teamId, teams.id)).leftJoin(projects, eq(issues.projectId, projects.id))
		.leftJoin(user, eq(issues.assigneeId, user.id)).where(and(
			eq(issues.workspaceId, workspaceId), isNull(issues.archivedAt),
			ids ? inArray(issues.id, ids) : undefined,
			filters.team ? eq(issues.teamId, filters.team) : undefined,
			filters.cycle ? eq(issues.cycleId, filters.cycle) : undefined,
			filters.scope === 'mine' ? eq(issues.assigneeId, memberId) : undefined,
			filters.scope === 'active' ? inArray(issues.status, ['todo', 'in_progress']) : undefined,
			filters.scope === 'backlog' ? eq(issues.status, 'backlog') : undefined,
			filters.status ? eq(issues.status, filters.status) : undefined,
			filters.priority ? eq(issues.priority, filters.priority) : undefined,
			filters.project ? eq(issues.projectId, filters.project) : undefined,
			filters.assignee ? eq(issues.assigneeId, filters.assignee) : undefined,
			filters.label ? arrayContains(issues.labels, [filters.label]) : undefined
		))
		.orderBy(desc(issues.number));
}

export type IssueSummary = Awaited<ReturnType<typeof listIssues>>[number];

export async function issueChoices(workspaceId: string, reader: DatabaseReader = db) {
	const [members, projectChoices, milestoneChoices, activeCycles, teams, participants] = await Promise.all([
		availableMembers(reader),
		reader.select({ id: projects.id, title: projects.title, leadTeamId: projects.leadTeamId }).from(projects)
			.where(eq(projects.workspaceId, workspaceId)).orderBy(asc(projects.title)),
		reader.select({ id: milestones.id, title: milestones.title, projectId: milestones.projectId }).from(milestones)
			.where(eq(milestones.workspaceId, workspaceId)).orderBy(asc(milestones.title)),
		reader.select({ id: cycles.id, number: cycles.number, teamId: cycles.teamId }).from(cycles).where(and(eq(cycles.workspaceId, workspaceId), isNull(cycles.closedAt))),
		listTeams(workspaceId, reader),
		reader.select({ projectId: projectTeams.projectId, teamId: projectTeams.teamId }).from(projectTeams).where(eq(projectTeams.workspaceId, workspaceId))
	]);
	const teamIdsByProject = new Map<string, string[]>();
	for (const { projectId, teamId } of participants) {
		const teamIds = teamIdsByProject.get(projectId) ?? [];
		teamIds.push(teamId);
		teamIdsByProject.set(projectId, teamIds);
	}
	return {
		members, projects: projectChoices.map((project) => ({ ...project, teamIds: teamIdsByProject.get(project.id) ?? [] })),
		milestones: milestoneChoices, activeCycles, teams
	};
}

export type IssueChoices = Awaited<ReturnType<typeof issueChoices>>;

export async function getIssue(workspaceId: string, id: string, reader: DatabaseReader = db) {
	const [issue] = await reader.select({ ...issueSummary, cycleNumber: cycles.number, description: issues.description, updatedAt: issues.updatedAt })
		.from(issues).innerJoin(teams, eq(issues.teamId, teams.id)).leftJoin(projects, eq(issues.projectId, projects.id)).leftJoin(user, eq(issues.assigneeId, user.id))
		.leftJoin(cycles, eq(issues.cycleId, cycles.id))
		.where(activeIssue(workspaceId, id));
	return issue;
}

function activeIssue(workspaceId: string, id: string) {
	return and(eq(issues.workspaceId, workspaceId), eq(issues.id, id), isNull(issues.archivedAt));
}

function validateChoices(input: IssueInput, choices: IssueChoices, currentAssignee?: string | null) {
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

async function projectAcceptsTeam(transaction: Transaction, workspaceId: string, projectId: string, teamId: string) {
	const [match] = await transaction.select({ teamId: projectTeams.teamId }).from(projectTeams)
		.where(and(eq(projectTeams.workspaceId, workspaceId), eq(projectTeams.projectId, projectId), eq(projectTeams.teamId, teamId)));
	return Boolean(match);
}

export async function createIssue(workspaceId: string, memberId: string, submission: ReturnType<typeof readIssueSubmission>) {
	const choices = await issueChoices(workspaceId);
	return db.transaction((transaction) => createIssueInTransaction(transaction, workspaceId, memberId, submission, choices));
}

export async function createIssueInTransaction(transaction: Transaction, workspaceId: string, memberId: string, submission: ReturnType<typeof readIssueSubmission>, choices: IssueChoices) {
	const { parentId } = submission;
	await lockProjectTeams(transaction, workspaceId);
	const drafts = [submission.issue, ...submission.children];
	if (drafts.some(({ cycleId }) => cycleId)) await lockCycleSchedule(transaction, workspaceId);

	let parentTeam: string | undefined;
	if (parentId) {
		const [parent] = await transaction.select({ teamId: issues.teamId }).from(issues).where(activeIssue(workspaceId, parentId)).for('update');
		if (!parent) throw new InvalidInput('Select an active parent issue.');
		parentTeam = parent.teamId;
	}
	const entries: (IssueInput & { teamId: string; id: string; workspaceId: string; createdBy: string })[] = [];
	for (const draft of drafts) {
		const { teamId: selected, ...input } = draft;
		const [project] = input.projectId ? await transaction.select({ leadTeamId: projects.leadTeamId }).from(projects)
			.where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, input.projectId))) : [];
		const teamId = selected ?? entries[0]?.teamId ?? parentTeam ?? project?.leadTeamId ?? choices.teams.find(({ isDefault }) => isDefault)?.id;
		if (!teamId || !choices.teams.some(({ id }) => id === teamId)) throw new InvalidInput('Select an available team.');
		validateChoices(input, choices);
		if (input.projectId && !await projectAcceptsTeam(transaction, workspaceId, input.projectId, teamId)) {
			throw new InvalidInput('Select a project that includes this team.');
		}
		await validateCycleAssignment(transaction, workspaceId, teamId, input.cycleId);
		entries.push({ ...input, teamId, id: randomUUID(), workspaceId, createdBy: memberId });
	}
	const [root, ...children] = entries;
	await transaction.insert(issues).values(entries);
	const relations: (typeof issueRelations.$inferInsert)[] = children.map(({ id }) => ({ workspaceId, sourceId: id, targetId: root.id, kind: 'parent' as const }));
	if (parentId) relations.push({ workspaceId, sourceId: root.id, targetId: parentId, kind: 'parent' });
	if (relations.length) await transaction.insert(issueRelations).values(relations);
	const rootChanges = [{ field: 'Issue created' }];
	if (children.length) rootChanges.push({ field: children.length === 1 ? 'Sub-issue added' : 'Sub-issues added' });
	if (parentId) rootChanges.push({ field: 'Parent issue link added' });
	const activity: (typeof issueActivity.$inferInsert)[] = [
		{ workspaceId, issueId: root.id, actorId: memberId, changes: rootChanges },
		...children.map(({ id }) => ({
			workspaceId, issueId: id, actorId: memberId, changes: [{ field: 'Issue created' }, { field: 'Parent issue link added' }]
		}))
	];
	if (parentId) activity.push({ workspaceId, issueId: parentId, actorId: memberId, changes: [{ field: 'Sub-issue added' }] });
	const events = await transaction.insert(issueActivity).values(activity).returning({ eventId: issueActivity.id, issueId: issueActivity.issueId });
	const byIssue = new Map(events.map((event) => [event.issueId, event.eventId]));
	for (const entry of entries) {
		await notifyInbox(transaction, { eventId: byIssue.get(entry.id)!, issueId: entry.id, workspaceId, kind: 'assignment' }, entry.assigneeId, memberId);
	}
	return root.id;
}

export class IssueConflict extends Error {}

export async function updateIssue(workspaceId: string, memberId: string, id: string, version: number, input: Partial<IssueInput>) {
	const choices = await issueChoices(workspaceId);
	return writeIssue(workspaceId, memberId, id, version, input, choices);
}

export function moveIssue(workspaceId: string, memberId: string, id: string, version: number, status: IssueStatus) {
	return writeIssue(workspaceId, memberId, id, version, { status });
}

export function archiveIssue(workspaceId: string, memberId: string, id: string, version: number) {
	return writeIssue(workspaceId, memberId, id, version, { archivedAt: new Date() });
}

type IssueFields = Partial<IssueInput> & { archivedAt?: Date };

async function writeIssue(workspaceId: string, memberId: string, id: string, version: number, fields: IssueFields, choices?: IssueChoices) {
	return db.transaction((transaction) => writeIssueInTransaction(transaction, workspaceId, memberId, id, version, fields, choices));
}

export async function writeIssueInTransaction(transaction: Transaction, workspaceId: string, memberId: string, id: string, version: number, fields: IssueFields, choices?: IssueChoices) {
	if (choices) await lockProjectTeams(transaction, workspaceId);
	if (fields.cycleId) await lockCycleSchedule(transaction, workspaceId);
	const active = activeIssue(workspaceId, id);
	const [current] = await transaction.select().from(issues).where(active).for('update');
	if (!current) return false;
	if (current.version !== version) throw new IssueConflict('This issue changed. Reload it and try again.');
	if (fields.projectId !== undefined && fields.projectId !== current.projectId && fields.milestoneId === undefined) {
		fields = { ...fields, milestoneId: null };
	}
	if (choices) validateChoices({ ...current, ...fields }, choices, current.assigneeId);
	if (fields.projectId && !await projectAcceptsTeam(transaction, workspaceId, fields.projectId, current.teamId)) {
		throw new InvalidInput('Select a project that includes this team.');
	}
	if (fields.cycleId && fields.cycleId !== current.cycleId) {
		await validateCycleAssignment(transaction, workspaceId, current.teamId, fields.cycleId);
	}
	const changes = describeChanges(current, fields);
	if (changes.length) {
		await transaction.update(issues).set({ ...fields, version: sql`${issues.version} + 1`, updatedAt: new Date() }).where(active);
		const [event] = await transaction.insert(issueActivity).values({ workspaceId, issueId: id, actorId: memberId, changes })
			.returning({ id: issueActivity.id });
		if (fields.assigneeId !== current.assigneeId) {
			await notifyInbox(transaction, { eventId: event.id, issueId: id, workspaceId, kind: 'assignment' }, fields.assigneeId, memberId);
		}
	}
	return true;
}

export async function transferIssue(workspaceId: string, memberId: string, id: string, version: number, teamId: string, detachProject: boolean) {
	const choices = await listTeams(workspaceId);
	const target = choices.find((team) => team.id === teamId);
	if (!target) throw new InvalidInput('Select an available team.');
	return db.transaction(async (transaction) => {
		await lockProjectTeams(transaction, workspaceId);
		await lockCycleSchedule(transaction, workspaceId);
		const active = activeIssue(workspaceId, id);
		const [current] = await transaction.select().from(issues).where(active).for('update');
		if (!current) return false;
		if (current.version !== version) throw new IssueConflict('This issue changed. Reload it and try again.');
		if (current.teamId === teamId) throw new InvalidInput('Choose a different team.');
		const detaches = Boolean(current.projectId && !await projectAcceptsTeam(transaction, workspaceId, current.projectId, teamId));
		if (detaches !== detachProject) throw new IssueConflict('The project’s teams changed. Review the move again.');
		const fields = { cycleId: null, ...(detaches ? { projectId: null, milestoneId: null } : {}) };
		const changes = [
			{ field: 'Team', from: choices.find(({ id }) => id === current.teamId)?.name ?? 'Former team', to: target.name },
			...describeChanges(current, fields)
		];
		await transaction.update(issues).set({ ...fields, teamId, version: sql`${issues.version} + 1`, updatedAt: new Date() }).where(active);
		await transaction.insert(issueActivity).values({ workspaceId, issueId: id, actorId: memberId, changes });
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
