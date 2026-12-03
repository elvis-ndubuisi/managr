import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { requestTypes } from '#lib/features/intake/request.ts';
import { db, type Transaction } from './db';
import { issues, requestActivity, requests, teams, user } from './db/schema';
import { field, InvalidInput, optionalUuidSchema, parseForm, parseInput, titleSchema } from './form-input';
import { notifyInbox } from './inbox';
import { createIssueInTransaction, issueChoices } from './issues';
import { teamIdSchema } from './teams';

const remark = z.string().max(5_000);
const requiredRemark = remark.min(1, 'Enter a reason or add more information.');
const requestInput = z.object({
	title: titleSchema, teamId: teamIdSchema, type: z.enum(requestTypes),
	context: z.string().max(20_000), customer: z.string().max(160),
	sourceUrl: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(2_048)])
});
const actions = z.enum(['accept', 'link_accept', 'duplicate', 'decline', 'request_info', 'add_info', 'reroute']);

export function listRequests(workspaceId: string, teamId?: string) {
	return db.select({ id: requests.id, title: requests.title, outcome: requests.outcome, type: requests.type, team: teams.name, updatedAt: requests.updatedAt })
		.from(requests).innerJoin(teams, eq(requests.teamId, teams.id)).where(and(eq(requests.workspaceId, workspaceId),
			teamId ? eq(requests.teamId, teamId) : undefined)).orderBy(desc(requests.updatedAt)).limit(100);
}

export async function getRequest(workspaceId: string, requestId: string) {
	const [request] = await db.select({ record: requests, team: teams.name, reporter: user.name, issueNumber: issues.number, issueArchived: issues.archivedAt })
		.from(requests).innerJoin(teams, eq(requests.teamId, teams.id)).leftJoin(user, eq(requests.reporterId, user.id))
		.leftJoin(issues, eq(requests.issueId, issues.id)).where(and(eq(requests.workspaceId, workspaceId), eq(requests.id, requestId)));
	if (!request) return;
	const history = await db.select({ id: requestActivity.id, createdAt: requestActivity.createdAt, action: requestActivity.action,
		message: requestActivity.message, actor: user.name }).from(requestActivity).leftJoin(user, eq(requestActivity.actorId, user.id))
		.where(and(eq(requestActivity.workspaceId, workspaceId), eq(requestActivity.requestId, requestId))).orderBy(desc(requestActivity.createdAt));
	return { ...request, history };
}

export function issueRequests(workspaceId: string, issueId: string) {
	return db.select({ id: requests.id, title: requests.title, outcome: requests.outcome, sourceUrl: requests.sourceUrl, reason: requestActivity.message })
		.from(requests).leftJoin(requestActivity, and(eq(requestActivity.workspaceId, requests.workspaceId),
			eq(requestActivity.requestId, requests.id), inArray(requestActivity.action, ['accepted', 'duplicate']))).where(and(eq(requests.workspaceId, workspaceId), eq(requests.issueId, issueId))).orderBy(desc(requests.updatedAt));
}

export async function submitRequest(workspaceId: string, reporterId: string, form: FormData) {
	const { sourceUrl, customer, ...input } = parseForm(requestInput, form);
	return db.transaction((transaction) => recordRequest(transaction, {
		...input, workspaceId, reporterId, sourceUrl: sourceUrl || null, customer: customer || null
	}));
}

export async function recordRequest(transaction: Transaction, input: typeof requests.$inferInsert) {
	const { workspaceId, teamId, reporterId } = input;
	const [team] = await transaction.select({ id: teams.id }).from(teams).where(and(eq(teams.workspaceId, workspaceId), eq(teams.id, teamId)));
	if (!team) throw new InvalidInput('Select an available team.');
	const [request] = await transaction.insert(requests).values(input).returning({ id: requests.id });
	await transaction.insert(requestActivity).values({ workspaceId, requestId: request.id, actorId: reporterId, action: 'submitted' });
	return request.id;
}

export async function reviewRequest(workspaceId: string, requestId: string, actorId: string, form: FormData) {
	const operation = parseInput(actions, field(form, 'operation'));
	const scope = and(eq(requests.workspaceId, workspaceId), eq(requests.id, requestId));
	const message = parseInput(['duplicate', 'decline', 'request_info', 'add_info'].includes(operation) ? requiredRemark : remark, field(form, 'message'));
	return db.transaction(async (transaction) => {
		const [current] = await transaction.select().from(requests).where(scope).for('update');
		if (!current) throw new InvalidInput('This request is unavailable.');
		if ((operation === 'accept' || operation === 'link_accept') && current.outcome === 'accepted') return current.issueId;
		if (current.outcome !== 'new' && current.outcome !== 'needs_information') throw new InvalidInput('This request already has a decision.');

		let teamId = current.teamId;
		let issueId: string | null = null;
		let outcome = current.outcome as typeof requests.$inferSelect.outcome;
		let action: typeof requestActivity.$inferInsert.action;
		let activityMessage = message;
		switch (operation) {
			case 'accept': {
				const choices = await issueChoices(workspaceId, transaction);
				const projectId = parseInput(optionalUuidSchema, field(form, 'projectId'));
				const assigneeId = field(form, 'assigneeId') || null;
				issueId = await createIssueInTransaction(transaction, workspaceId, actorId, {
					issue: { title: current.title, description: current.context, teamId, projectId, assigneeId, status: 'backlog',
						cycleId: null, milestoneId: null, labels: [], estimate: null, priority: 'none' }, parentId: null, children: []
				}, choices);
				outcome = action = 'accepted';
				break;
			}
			case 'link_accept':
			case 'duplicate': {
				const target = parseInput(z.union([z.guid(), z.string().regex(/^MNG-[1-9]\d{0,9}$/i)]), field(form, 'issueId'));
				const isKey = target.toUpperCase().startsWith('MNG-');
				const numericKey = isKey ? Number(target.slice(4)) : 0;
				if (numericKey > 2147483647) throw new InvalidInput('Select an active issue in this workspace.');
				const [issue] = await transaction.select({ id: issues.id }).from(issues).where(and(eq(issues.workspaceId, workspaceId),
					isKey ? eq(issues.number, numericKey) : eq(issues.id, target), isNull(issues.archivedAt),
					operation === 'link_accept' ? eq(issues.teamId, teamId) : undefined)).for('update');
				if (!issue) throw new InvalidInput('Select an active issue in this workspace.');
				issueId = issue.id;
				outcome = action = operation === 'duplicate' ? 'duplicate' : 'accepted';
				break;
			}
			case 'decline': outcome = action = 'declined'; break;
			case 'request_info': outcome = action = 'needs_information'; break;
			case 'add_info':
				if (outcome !== 'needs_information') throw new InvalidInput('This request is ready for review.');
				outcome = 'new';
				action = 'information_added';
				break;
			case 'reroute': {
				if (outcome !== 'new') throw new InvalidInput('Only new requests can be rerouted.');
				teamId = parseInput(teamIdSchema, field(form, 'teamId'));
				const [team] = await transaction.select({ name: teams.name }).from(teams)
					.where(and(eq(teams.workspaceId, workspaceId), eq(teams.id, teamId)));
				if (!team || teamId === current.teamId) throw new InvalidInput('Select a different team.');
				action = 'rerouted';
				activityMessage = [team.name, message].filter(Boolean).join(' · ');
				break;
			}
		}
		await transaction.update(requests).set({ teamId, issueId, outcome, updatedAt: new Date() }).where(scope);
		const [event] = await transaction.insert(requestActivity).values({ workspaceId, requestId, actorId, action, message: activityMessage || null })
			.returning({ id: requestActivity.id });
		if (outcome !== current.outcome && outcome !== 'new') {
			await notifyInbox(transaction, { eventId: event.id, workspaceId, requestId, kind: 'request_decision' }, current.reporterId, actorId);
		}
		return issueId;
	});
}
