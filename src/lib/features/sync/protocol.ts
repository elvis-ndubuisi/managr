import { z } from 'zod';
import { issuePriorities, issueStatuses } from '#lib/features/issues/issue.ts';

export const syncProtocol = 1;
export const replayWindowMs = 30 * 24 * 60 * 60 * 1000;
export const cursorSchema = z.string().regex(/^\d{1,19}$/).refine((value) => BigInt(value) <= 9223372036854775807n);
export const issuePatchSchema = z.strictObject({
	title: z.string().trim().min(1).max(160).optional(),
	description: z.string().trim().max(20_000).optional(),
	status: z.enum(issueStatuses).optional(),
	priority: z.enum(issuePriorities).optional(),
	assigneeId: z.string().min(1).max(128).nullable().optional(),
	labels: z.array(z.string().trim().toLowerCase().min(1).max(30)).max(10).transform((labels) => [...new Set(labels)]).optional(),
	estimate: z.number().int().min(1).max(100).nullable().optional()
}).refine((patch) => Object.keys(patch).length > 0);

export const syncMutationSchema = z.strictObject({
	mutationId: z.guid(),
	issueId: z.guid(),
	baseVersion: z.number().int().nonnegative().max(2147483647),
	patch: issuePatchSchema
});

export type IssuePatch = z.output<typeof issuePatchSchema>;
export type SyncMutation = z.output<typeof syncMutationSchema>;
