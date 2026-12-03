import { error, fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { archiveIssue, getIssue, issueChoices, transferIssue, updateIssue } from '#lib/server/issues.ts';
import { readIssueInput, readIssueProperty } from '#lib/server/issue-input.ts';
import { issueFailure, issueVersion } from '#lib/server/issue-actions.ts';
import { issuePullRequests } from '#lib/server/provider-deliveries.ts';
import { issueRequests } from '#lib/server/requests.ts';
import { z } from 'zod';
import { teamIdSchema } from '#lib/server/teams.ts';
import { isUuid, parseForm } from '#lib/server/form-input.ts';
import { addComment, getIssueThread, readComment } from '#lib/server/issue-thread.ts';
import { addRelation, issueRelationsPage, removeRelation } from '#lib/server/issue-relations.ts';

export const load: PageServerLoad = async ({ locals, params }) => {
	const { workspace } = await requireWorkspace(locals);
	if (!isUuid(params.id)) error(404, 'Issue not found.');
	const [issue, choices, thread, relations, sources, pullRequests] = await Promise.all([
		getIssue(workspace.id, params.id), issueChoices(workspace.id), getIssueThread(workspace.id, params.id), issueRelationsPage(workspace.id, params.id), issueRequests(workspace.id, params.id), issuePullRequests(workspace.id, params.id)
	]);
	if (!issue) error(404, 'Issue not found.');
	return { issue, choices, relations, sources, pullRequests, ...thread };
};

const transferInput = z.object({ teamId: teamIdSchema, detachProject: z.enum(['true', 'false']).transform((value) => value === 'true') });

export const actions: Actions = {
	transfer: async ({ locals, params, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		if (!isUuid(params.id)) error(404, 'Issue not found.');
		try {
			const form = await request.formData();
			const { teamId, detachProject } = parseForm(transferInput, form);
			if (!await transferIssue(workspace.id, member.id, params.id, issueVersion(form), teamId, detachProject)) {
				return fail(404, { message: 'This issue is no longer available.' });
			}
			return { saved: true };
		} catch (failure) { return issueFailure(failure); }
	},
	property: async ({ locals, params, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		if (!isUuid(params.id)) error(404, 'Issue not found.');
		try {
			const form = await request.formData();
			const updated = await updateIssue(workspace.id, member.id, params.id, issueVersion(form), readIssueProperty(form));
			if (!updated) return fail(404, { message: 'This issue is no longer available.' });
			return { saved: true };
		} catch (error) {
			return issueFailure(error);
		}
	},
	update: async ({ locals, params, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		if (!isUuid(params.id)) error(404, 'Issue not found.');
		try {
			const form = await request.formData();
			const updated = await updateIssue(workspace.id, member.id, params.id, issueVersion(form), readIssueInput(form));
			if (!updated) return fail(404, { message: 'This issue is no longer available.' });
			return { saved: true };
		} catch (error) {
			return issueFailure(error);
		}
	},
	archive: async ({ locals, params, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		if (!isUuid(params.id)) error(404, 'Issue not found.');
		try {
			const updated = await archiveIssue(workspace.id, member.id, params.id, issueVersion(await request.formData()));
			if (!updated) return fail(404, { message: 'This issue is no longer available.' });
			redirect(303, '/issues');
		} catch (error) {
			return issueFailure(error);
		}
	},
	comment: async ({ locals, params, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		if (!isUuid(params.id)) error(404, 'Issue not found.');
		try {
			const added = await addComment(workspace.id, params.id, member.id, readComment(await request.formData()));
			if (!added) return fail(404, { message: 'This issue is no longer available.' });
			return { saved: true };
		} catch (error) {
			return issueFailure(error);
		}
	},
	relation: async ({ locals, params, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		if (!isUuid(params.id)) error(404, 'Issue not found.');
		try {
			const form = await request.formData();
			const change = form.get('operation') === 'remove' ? removeRelation : addRelation;
			await change(workspace.id, params.id, member.id, form);
			return { saved: true };
		} catch (error) {
			return issueFailure(error);
		}
	}
};
