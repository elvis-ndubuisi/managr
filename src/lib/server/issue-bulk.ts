import { z } from 'zod';
import { issuePriorities, issueStatuses } from '#lib/features/issues/issue.ts';
import { InvalidInput } from './form-input';
import { IssueConflict, updateIssue } from './issues';

const item = z.object({ id: z.guid(), version: z.number().int().positive().max(2_147_483_647) });
export const bulkInput = z.object({
	items: z.array(item).min(1).max(100).refine((items) => new Set(items.map(({ id }) => id)).size === items.length),
	change: z.discriminatedUnion('field', [
		z.object({ field: z.literal('status'), value: z.enum(issueStatuses) }),
		z.object({ field: z.literal('priority'), value: z.enum(issuePriorities) }),
		z.object({ field: z.literal('assigneeId'), value: z.string().min(1).max(255).nullable() })
	])
});

export async function applyIssueBulk(workspaceId: string, member: string, { items, change }: z.output<typeof bulkInput>) {
	const results: { id: string; message?: string }[] = [];
	for (const { id, version } of items) {
		try {
			const changed = await updateIssue(workspaceId, member, id, version, { [change.field]: change.value });
			results.push(changed ? { id } : { id, message: 'This issue is no longer available.' });
		} catch (failure) {
			if (failure instanceof IssueConflict || failure instanceof InvalidInput) results.push({ id, message: failure.message });
			else {
				console.error('Bulk edit failed', { issueId: id, errorType: failure instanceof Error ? failure.name : 'unknown' });
				results.push({ id, message: 'The issue could not be saved. Refresh it and retry.' });
			}
		}
	}
	return results;
}
