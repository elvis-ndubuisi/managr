import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { createIssue, listIssues, moveIssue } from '#lib/server/issues.ts';
import { readIssueInput, statusField } from '#lib/server/issue-input.ts';
import { issueFailure, issueId, issueVersion } from '#lib/server/issue-actions.ts';
import { deleteIssueView, issueView, readFilters, savedIssueViews, saveIssueView } from '#lib/server/issue-views.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { workspace, member } = await requireWorkspace(locals);
	const filters = readFilters(url.searchParams);
	const [issues, savedViews] = await Promise.all([listIssues(workspace.id, filters), savedIssueViews(workspace.id, member.id)]);
	return { issues, filters, savedViews, view: issueView(url.searchParams.get('view')) };
};

export const actions: Actions = {
	create: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		try {
			const id = await createIssue(workspace.id, member.id, readIssueInput(await request.formData()));
			redirect(303, `/issues/${id}`);
		} catch (error) {
			return issueFailure(error);
		}
	},
	status: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		try {
			const form = await request.formData();
			const updated = await moveIssue(workspace.id, member.id, issueId(form), issueVersion(form), statusField(form));
			if (!updated) return fail(404, { message: 'This issue is no longer available.' });
			return { saved: true };
		} catch (error) {
			return issueFailure(error);
		}
	},
	view: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		try {
			const form = await request.formData();
			if (form.get('operation') === 'delete') await deleteIssueView(workspace.id, member.id, issueId(form));
			else await saveIssueView(workspace.id, member.id, form);
			return { saved: true };
		} catch (error) {
			return issueFailure(error);
		}
	}
};
