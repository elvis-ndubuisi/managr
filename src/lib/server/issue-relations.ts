import { and, asc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, type DatabaseReader } from './db';
import { issueActivity, issueRelations, issues } from './db/schema';
import { field, InvalidInput, parseForm, parseInput } from './form-input';
import { relationLabels, type RelationDirection } from '#lib/features/issues/relations.ts';

const relationshipError = 'Select another issue and a relationship.';
const relationSchema = z.object({
	relatedId: z.guid(relationshipError),
	direction: z.enum(Object.keys(relationLabels) as RelationDirection[], relationshipError)
});
const relationIdSchema = z.guid('Select a relationship to remove.');

export async function issueRelationsPage(workspaceId: string, issueId: string, reader: DatabaseReader = db) {
	const [links, choices] = await Promise.all([
		reader.select().from(issueRelations).where(and(eq(issueRelations.workspaceId, workspaceId),
			or(eq(issueRelations.sourceId, issueId), eq(issueRelations.targetId, issueId)))),
		reader.select({ id: issues.id, number: issues.number, title: issues.title, archivedAt: issues.archivedAt }).from(issues)
			.where(and(eq(issues.workspaceId, workspaceId), ne(issues.id, issueId))).orderBy(asc(issues.number))
	]);
	const issuesById = new Map(choices.map((issue) => [issue.id, issue]));
	const related = links.flatMap((link) => {
		const outgoing = link.sourceId === issueId;
		const other = issuesById.get(outgoing ? link.targetId : link.sourceId);
		if (!other) return [];
		const direction = outgoing ? link.kind : ({ parent: 'child', blocks: 'blocked_by', duplicates: 'duplicated_by' } as const)[link.kind];
		return [{ id: link.id, issue: other, label: relationLabels[direction] }];
	});
	return { related, choices: choices.filter((issue) => !issue.archivedAt) };
}

export async function addRelation(workspaceId: string, issueId: string, actorId: string, form: FormData) {
	const { relatedId, direction } = parseForm(relationSchema, form);
	if (relatedId === issueId) throw new InvalidInput(relationshipError);
	const kind = direction === 'child' ? 'parent' : direction === 'blocked_by' ? 'blocks' : direction === 'duplicated_by' ? 'duplicates' : direction;
	const reverse = direction === 'child' || direction === 'blocked_by' || direction === 'duplicated_by';
	const [sourceId, targetId] = reverse ? [relatedId, issueId] : [issueId, relatedId];
	await db.transaction(async (transaction) => {
		await transaction.execute(sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId}, 1))`);
		const available = await transaction.select({ id: issues.id }).from(issues)
			.where(and(eq(issues.workspaceId, workspaceId), inArray(issues.id, [sourceId, targetId]), isNull(issues.archivedAt)));
		if (available.length !== 2) throw new InvalidInput('Both issues must be active in this workspace.');
		const edges = await transaction.select({ sourceId: issueRelations.sourceId, targetId: issueRelations.targetId }).from(issueRelations)
			.where(and(eq(issueRelations.workspaceId, workspaceId), eq(issueRelations.kind, kind)));
		if (edges.some((edge) => edge.sourceId === sourceId && edge.targetId === targetId)) return;
		if (kind === 'parent' && edges.some((edge) => edge.sourceId === sourceId)) {
			throw new InvalidInput('This sub-issue already has a parent. Remove that link first.');
		}
		const pending = [targetId];
		const visited = new Set<string>();
		while (pending.length) {
			const current = pending.pop()!;
			if (current === sourceId) throw new InvalidInput('This relationship would create a loop.');
			if (visited.has(current)) continue;
			visited.add(current);
			for (const edge of edges) if (edge.sourceId === current) pending.push(edge.targetId);
		}
		await transaction.insert(issueRelations).values({ workspaceId, sourceId, targetId, kind });
		await transaction.insert(issueActivity).values({ workspaceId, issueId, actorId, changes: [{ field: `${relationLabels[direction]} link added` }] });
	});
}

export async function removeRelation(workspaceId: string, issueId: string, actorId: string, form: FormData) {
	const id = parseInput(relationIdSchema, field(form, 'relationId'));
	await db.transaction(async (transaction) => {
		await transaction.execute(sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId}, 1))`);
		const [deleted] = await transaction.delete(issueRelations).where(and(eq(issueRelations.workspaceId, workspaceId), eq(issueRelations.id, id),
			or(eq(issueRelations.sourceId, issueId), eq(issueRelations.targetId, issueId)))).returning({ id: issueRelations.id });
		if (deleted) await transaction.insert(issueActivity).values({ workspaceId, issueId, actorId, changes: [{ field: 'Issue link removed' }] });
	});
}
