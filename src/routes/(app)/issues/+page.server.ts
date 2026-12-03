import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { listIssues, moveIssue } from '#lib/server/issues.ts';
import { statusField } from '#lib/server/issue-input.ts';
import { createIssueAction, issueFailure, issueId, issueVersion } from '#lib/server/issue-actions.ts';
import { deleteIssueView, issueView, readFilters, savedIssueViews, saveIssueView } from '#lib/server/issue-views.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { workspace, member } = await requireWorkspace(locals);
	const filters = readFilters(url.searchParams);
	const [issues, savedViews] = await Promise.all([listIssues(workspace.id, member.id, filters), savedIssueViews(workspace.id, member.id)]);
	return { issues, filters, savedViews, view: issueView(url.searchParams.get('view')) };
};

export const actions: Actions = {
	create: createIssueAction,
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
