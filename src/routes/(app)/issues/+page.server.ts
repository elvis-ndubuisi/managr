import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { listIssues, moveIssue } from '#lib/server/issues.ts';
import { statusField } from '#lib/server/issue-input.ts';
import { createIssueAction, issueFailure, issueId, issueVersion } from '#lib/server/issue-actions.ts';
import { deleteIssueView, getSavedIssueView, issueView, readCycleScope, readFilters, savedIssueViews, saveIssueView } from '#lib/server/issue-views.ts';

import { InvalidInput, isUuid, parseInput } from '#lib/server/form-input.ts';
import { isWorkspaceAdmin } from '#lib/server/teams.ts';
import { applyIssueBulk, bulkInput } from '#lib/server/issue-bulk.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { workspace, member } = await requireWorkspace(locals);
	const savedId = url.searchParams.get('saved');
	if (savedId && !isUuid(savedId)) error(404, 'View not found.');
	const saved = savedId ? await getSavedIssueView(workspace.id, member.id, savedId) : undefined;
	if (savedId && !saved) error(404, 'View not found.');
	const override = url.searchParams.get('override') === '1';
	const filters = saved && !override ? { ...saved.filters } : readFilters(url.searchParams);
	if (saved?.teamId) filters.team = saved.teamId;
	const cycle = await readCycleScope(workspace.id, filters).catch((failure) => {
		if (failure instanceof InvalidInput) error(404, failure.message);
		throw failure;
	});
	if (cycle) filters.team = cycle.teamId;
	const [issues, savedViews] = await Promise.all([listIssues(workspace.id, member.id, filters), savedIssueViews(workspace.id, member.id)]);
	return {
		issues, filters, savedViews, saved, cycle, memberId: member.id, canAdmin: isWorkspaceAdmin(member),
		view: saved && !override ? saved.view : issueView(url.searchParams.get('view'))
	};
};

export const actions: Actions = {
	create: createIssueAction,
	bulk: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		try {
			const form = await request.formData();
			let input: unknown;
			try { input = JSON.parse(String(form.get('input'))); }
			catch { return fail(400, { message: 'Select issues and a bulk change.' }); }
			return { results: await applyIssueBulk(workspace.id, member.id, parseInput(bulkInput, input)) };
		} catch (failure) { return issueFailure(failure); }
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
			if (form.get('operation') === 'delete') await deleteIssueView(workspace.id, member.id, issueId(form), isWorkspaceAdmin(member));
			else await saveIssueView(workspace.id, member.id, form, isWorkspaceAdmin(member));
			return { saved: true };
		} catch (error) {
			return issueFailure(error);
		}
	}
};
