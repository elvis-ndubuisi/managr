import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { field, InvalidInput, parseInput } from './form-input';
import { readIssueSubmission } from './issue-input';
import { requireWorkspace } from './workspace';
import { createIssue, IssueConflict } from './issues';

const versionError = 'Reload the issue and try again.';
const versionSchema = z.coerce.number(versionError).int(versionError).min(1, versionError).max(2_147_483_647, versionError);
const issueIdSchema = z.guid('Select an issue.');

export function issueVersion(form: FormData) {
	return parseInput(versionSchema, field(form, 'version'));
}

export function issueId(form: FormData) {
	return parseInput(issueIdSchema, field(form, 'id'));
}

export function issueFailure(error: unknown) {
	if (error instanceof InvalidInput) return fail(400, { message: error.message });
	if (error instanceof IssueConflict) return fail(409, { message: error.message });
	throw error;
}

export async function createIssueAction({ locals, request }: { locals: App.Locals; request: Request }) {
	const { workspace, member } = await requireWorkspace(locals);
	try {
		const form = await request.formData();
		const id = await createIssue(workspace.id, member.id, readIssueSubmission(form));
		if (form.get('response') === 'inline') return { issueId: id };
		redirect(303, `/issues/${id}`);
	} catch (error) {
		return issueFailure(error);
	}
}
