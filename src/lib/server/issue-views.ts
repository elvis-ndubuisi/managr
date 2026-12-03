import { and, asc, eq, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { issuePriorities, issueStatuses } from '#lib/features/issues/issue.ts';
import { issueScopes, viewVisibilities, type IssueFilters, type IssueView } from '#lib/features/issues/issue-view.ts';
import { db } from './db';
import { cycles, issueViews, teams } from './db/schema';
import { field, InvalidInput, parseInput, uuidSchema } from './form-input';

const viewSchema = z.enum(['list', 'board']).catch('list');
const viewNameError = 'Enter a view name between 1 and 80 characters.';
const viewNameSchema = z.string().min(1, viewNameError).max(80, viewNameError);
const filterSchema = z.object({
	scope: z.enum(issueScopes).optional().catch(undefined),
	team: uuidSchema.optional().catch(undefined),
	cycle: uuidSchema.optional().catch(undefined),
	status: z.enum(issueStatuses).optional().catch(undefined),
	priority: z.enum(issuePriorities).optional().catch(undefined),
	project: uuidSchema.optional().catch(undefined),
	assignee: z.string().min(1).max(255).optional().catch(undefined),
	label: z.string().trim().min(1).max(30).toLowerCase().optional().catch(undefined)
});

export function issueView(value: unknown): IssueView {
	return viewSchema.parse(value);
}

export function readFilters(fields: Pick<URLSearchParams, 'get'> | FormData): IssueFilters {
	const filters = filterSchema.parse(Object.fromEntries(Object.keys(filterSchema.shape).map((key) => [key, fields.get(key)])));
	for (const key of Object.keys(filters) as (keyof IssueFilters)[]) {
		if (filters[key] === undefined) delete filters[key];
	}
	return filters;
}

function readableViews(workspaceId: string, memberId: string) {
	return and(eq(issueViews.workspaceId, workspaceId), or(eq(issueViews.ownerId, memberId), ne(issueViews.visibility, 'personal')));
}

export function savedIssueViews(workspaceId: string, memberId: string) {
	return db.select().from(issueViews).where(readableViews(workspaceId, memberId)).orderBy(asc(issueViews.title));
}

export async function getSavedIssueView(workspaceId: string, memberId: string, id: string) {
	const [view] = await db.select().from(issueViews).where(and(readableViews(workspaceId, memberId), eq(issueViews.id, id)));
	return view;
}

export async function readCycleScope(workspaceId: string, filters: IssueFilters) {
	if (!filters.cycle) return undefined;
	const [cycle] = await db.select({ id: cycles.id, teamId: cycles.teamId, number: cycles.number, closedAt: cycles.closedAt })
		.from(cycles).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.id, filters.cycle)));
	if (!cycle || (filters.team && cycle.teamId !== filters.team)) throw new InvalidInput('Select a cycle from this team.');
	return cycle;
}

export async function saveIssueView(workspaceId: string, ownerId: string, form: FormData, canAdmin = false) {
	const title = parseInput(viewNameSchema, field(form, 'title'));
	const visibility = parseInput(z.enum(viewVisibilities), field(form, 'visibility') || 'personal');
	const filters = readFilters(form);
	const cycle = await readCycleScope(workspaceId, filters);
	if (cycle) filters.team = cycle.teamId;
	const teamId = visibility === 'team' ? filters.team : null;
	if (visibility === 'team' && !teamId) throw new InvalidInput('Select a team filter to save a team view.');
	if (visibility !== 'personal' && filters.scope === 'mine') throw new InvalidInput('Choose an explicit assignee for a shared view.');
	if (teamId) {
		const [team] = await db.select({ id: teams.id }).from(teams).where(and(eq(teams.workspaceId, workspaceId), eq(teams.id, teamId)));
		if (!team) throw new InvalidInput('Select an available team.');
	}
	const config = { title, visibility, teamId: teamId ?? null, view: issueView(form.get('view')), filters };
	const id = field(form, 'id');
	if (id) {
		const [saved] = await db.update(issueViews).set(config).where(and(eq(issueViews.workspaceId, workspaceId),
			readableViews(workspaceId, ownerId), eq(issueViews.id, parseInput(uuidSchema, id)), canAdmin ? undefined : eq(issueViews.ownerId, ownerId)))
			.returning({ id: issueViews.id });
		if (!saved) throw new InvalidInput('This view is unavailable or you cannot edit it.');
	} else {
		await db.insert(issueViews).values({ workspaceId, ownerId, ...config }).onConflictDoNothing({
			target: [issueViews.workspaceId, issueViews.ownerId, issueViews.title]
		}).returning({ id: issueViews.id }).then(([saved]) => {
			if (!saved) throw new InvalidInput('You already have a view with this name. Open it to change the definition.');
		});
	}
}

export async function deleteIssueView(workspaceId: string, ownerId: string, id: string, canAdmin = false) {
	const [removed] = await db.delete(issueViews).where(and(eq(issueViews.workspaceId, workspaceId), readableViews(workspaceId, ownerId),
		eq(issueViews.id, id), canAdmin ? undefined : eq(issueViews.ownerId, ownerId))).returning({ id: issueViews.id });
	if (!removed) throw new InvalidInput('This view is unavailable or you cannot remove it.');
}
