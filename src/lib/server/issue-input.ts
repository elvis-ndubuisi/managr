import { z } from 'zod';
import { issuePriorities, issueStatuses } from '#lib/features/issues/issue.ts';
import { field, InvalidInput, nullableField, optionalUuidSchema, parseForm, parseInput, titleSchema } from './form-input';

const statusSchema = z.enum(issueStatuses, 'Select an issue status.');
const estimateError = 'Enter an estimate between 1 and 100 points.';
const labelsError = 'Use up to 10 labels of 30 characters each.';

const issueFields = {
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
};

const issueInputSchema = z.object(issueFields).refine(({ milestoneId, projectId }) => !milestoneId || Boolean(projectId), {
	path: ['milestoneId'], error: 'Select the milestone’s project.'
});
type IssueInput = z.output<typeof issueInputSchema>;
const propertySchema = z.enum(Object.keys(issueFields) as (keyof IssueInput)[], 'Select an editable issue property.');
const childrenSchema = z.array(z.record(z.string(), z.string()), 'Review the staged sub-issues and try again.');

export function statusField(form: FormData) {
	return parseInput(statusSchema, field(form, 'status'));
}

export function readIssueInput(form: FormData) {
	return parseForm(issueInputSchema, form);
}

function readIssueDraft(form: FormData) {
	return { ...readIssueInput(form), teamId: parseInput(optionalUuidSchema, field(form, 'teamId')) };
}

export function readIssueSubmission(form: FormData) {
	const issue = readIssueDraft(form);
	const parentId = parseInput(optionalUuidSchema, field(form, 'parentId'));
	let childValues: unknown;
	try { childValues = JSON.parse(field(form, 'children') || '[]'); }
	catch { throw new InvalidInput('Review the staged sub-issues and try again.'); }
	const children = parseInput(childrenSchema, childValues).map((values, index) => {
		const child = new FormData();
		for (const key of [...Object.keys(issueFields), 'teamId']) if (Object.hasOwn(values, key)) child.set(key, values[key]);
		try { return readIssueDraft(child); }
		catch (error) {
			if (error instanceof InvalidInput) throw new InvalidInput(`Sub-issue ${index + 1}: ${error.message}`);
			throw error;
		}
	});
	return { issue, parentId, children };
}

export function readIssueProperty(form: FormData): Partial<IssueInput> {
	const property = parseInput(propertySchema, field(form, 'property'));
	const result = issueFields[property].safeParse(field(form, 'value'));
	if (!result.success) throw new InvalidInput(result.error.issues[0].message);
	return { [property]: result.data };
}
