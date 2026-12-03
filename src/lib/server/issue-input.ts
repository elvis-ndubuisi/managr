import { z } from 'zod';
import { issuePriorities, issueStatuses } from '#lib/features/issues/issue.ts';
import { field, nullableField, optionalUuidSchema, parseForm, parseInput, titleSchema } from './form-input';

const statusSchema = z.enum(issueStatuses, 'Select an issue status.');
const estimateError = 'Enter an estimate between 1 and 100 points.';
const labelsError = 'Use up to 10 labels of 30 characters each.';

const issueInputSchema = z.object({
	title: titleSchema,
	description: z.string().max(20_000, 'Description must be 20,000 characters or fewer.'),
	priority: z.enum(issuePriorities, 'Select an issue priority.'),
	estimate: nullableField(z.coerce.number(estimateError).int(estimateError).min(1, estimateError).max(100, estimateError)),
	labels: z.string()
		.transform((value) => [...new Set(value.split(',').map((label) => label.trim().toLowerCase()).filter(Boolean))])
		.pipe(z.array(z.string().max(30, labelsError)).max(10, labelsError)),
	projectId: optionalUuidSchema,
	milestoneId: optionalUuidSchema,
	status: statusSchema,
	assigneeId: nullableField(z.string()),
	cycleId: optionalUuidSchema
}).refine(({ milestoneId, projectId }) => !milestoneId || Boolean(projectId), {
	path: ['milestoneId'], error: 'Select the milestone’s project.'
});

export function statusField(form: FormData) {
	return parseInput(statusSchema, field(form, 'status'));
}

export function readIssueInput(form: FormData) {
	return parseForm(issueInputSchema, form);
}
