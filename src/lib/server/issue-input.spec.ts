import { describe, expect, it } from 'vitest';
import { InvalidInput } from './form-input';
import { readIssueInput, readIssueSubmission, readIssueProperty } from './issue-input';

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

	it('validates each staged child as an issue and identifies a bad child', () => {
		const form = issueForm({ children: JSON.stringify([
			{ title: '  Test the composer  ', status: 'todo', priority: 'none' }
		]) });
		expect(readIssueSubmission(form).children).toMatchObject([{ title: 'Test the composer', status: 'todo' }]);
		form.set('children', JSON.stringify([{ title: ' ', status: 'todo', priority: 'none' }]));
		expect(() => readIssueSubmission(form)).toThrow('Sub-issue 1: Enter a title between 1 and 160 characters.');
	});

	it('validates an inline change with the same field rules as the composer', () => {
		expect(readIssueProperty(issueForm({ property: 'labels', value: ' UX, ux ' }))).toEqual({ labels: ['ux'] });
		expect(() => readIssueProperty(issueForm({ property: 'estimate', value: '0' }))).toThrow('Enter an estimate between 1 and 100 points.');
		expect(() => readIssueProperty(issueForm({ property: 'version', value: '7' }))).toThrow('Select an editable issue property.');
	});
});
