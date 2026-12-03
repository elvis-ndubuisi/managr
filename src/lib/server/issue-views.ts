import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { issuePriorities, issueStatuses } from '#lib/features/issues/issue.ts';
import { issueScopes, type IssueFilters, type IssueView } from '#lib/features/issues/issue-view.ts';
import { db } from './db';
import { issueViews } from './db/schema';
import { field, parseInput, uuidSchema } from './form-input';

const viewSchema = z.enum(['list', 'board']).catch('list');
const viewNameError = 'Enter a view name between 1 and 80 characters.';
const viewNameSchema = z.string().min(1, viewNameError).max(80, viewNameError);
const filterSchema = z.object({
	scope: z.enum(issueScopes).optional().catch(undefined),
	team: uuidSchema.optional().catch(undefined),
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

export function savedIssueViews(workspaceId: string, ownerId: string) {
	return db.select({ id: issueViews.id, title: issueViews.title, view: issueViews.view, filters: issueViews.filters })
		.from(issueViews).where(and(eq(issueViews.workspaceId, workspaceId), eq(issueViews.ownerId, ownerId)))
		.orderBy(asc(issueViews.title));
}

export async function saveIssueView(workspaceId: string, ownerId: string, form: FormData) {
	const title = parseInput(viewNameSchema, field(form, 'title'));
	const config = { view: issueView(form.get('view')), filters: readFilters(form) };
	await db.insert(issueViews).values({ workspaceId, ownerId, title, ...config }).onConflictDoUpdate({
		target: [issueViews.workspaceId, issueViews.ownerId, issueViews.title], set: config
	});
}

export async function deleteIssueView(workspaceId: string, ownerId: string, id: string) {
	await db.delete(issueViews).where(and(eq(issueViews.workspaceId, workspaceId), eq(issueViews.ownerId, ownerId), eq(issueViews.id, id)));
}
