import { describe, expect, it } from 'vitest';
import { InvalidInput } from './form-input';
import { readIssueInput } from './issue-input';

function issueForm(fields: Record<string, string>) {
	const form = new FormData();
	const values = { title: 'Review pilot feedback', status: 'todo', priority: 'medium', ...fields };
	for (const [key, value] of Object.entries(values)) form.set(key, value);
	return form;
}

describe('issue form validation', () => {
	it('normalizes labels and leaves a blank estimate and blank associations unset', () => {
		expect(readIssueInput(issueForm({ labels: ' Bugs, bugs, , UI ', estimate: ' ' }))).toMatchObject({
			labels: ['bugs', 'ui'], estimate: null, projectId: null, milestoneId: null, assigneeId: null
		});
	});

	it.each(['0', '2.5', '101', 'unknown'])('rejects estimate %s with the form error', (estimate) => {
		expect(() => readIssueInput(issueForm({ estimate }))).toThrow(new InvalidInput('Enter an estimate between 1 and 100 points.'));
	});

	it('requires a project when a milestone is supplied', () => {
		expect(() => readIssueInput(issueForm({ milestoneId: 'abcdef01-abcd-abcd-abcd-abcdef123456' })))
			.toThrow(new InvalidInput('Select the milestone’s project.'));
	});
});
