import { error } from '@sveltejs/kit';
import { isUuid } from '#lib/server/form-input.ts';
import { issueFailure } from '#lib/server/issue-actions.ts';
import { issueChoices } from '#lib/server/issues.ts';
import { getRequest, reviewRequest } from '#lib/server/requests.ts';
import { requireWorkspace } from '#lib/server/workspace.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const { workspace } = await requireWorkspace(locals);
	if (!isUuid(params.id)) error(404, 'Request not found.');
	const [detail, choices] = await Promise.all([getRequest(workspace.id, params.id), issueChoices(workspace.id)]);
	if (!detail) error(404, 'Request not found.');
	return { ...detail, teams: choices.teams, projects: choices.projects.filter(({ teamIds }) => teamIds.includes(detail.record.teamId)), members: choices.members };
};

export const actions: Actions = {
	review: async ({ locals, request, params }) => {
		const { workspace, member } = await requireWorkspace(locals);
		if (!isUuid(params.id)) error(404, 'Request not found.');
		try {
			const issueId = await reviewRequest(workspace.id, params.id, member.id, await request.formData());
			return { saved: true, issueId };
		} catch (failure) { return issueFailure(failure); }
	}
};
