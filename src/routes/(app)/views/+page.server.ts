import type { Actions, PageServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { isWorkspaceAdmin } from '#lib/server/teams.ts';
import { issueFailure, issueId } from '#lib/server/issue-actions.ts';
import { deleteIssueView, savedIssueViews } from '#lib/server/issue-views.ts';

export const load: PageServerLoad = async ({ locals }) => {
	const { workspace, member } = await requireWorkspace(locals);
	return { views: await savedIssueViews(workspace.id, member.id), memberId: member.id, canAdmin: isWorkspaceAdmin(member) };
};

export const actions: Actions = {
	remove: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		try {
			await deleteIssueView(workspace.id, member.id, issueId(await request.formData()), isWorkspaceAdmin(member));
			return { removed: true };
		} catch (error) {
			return issueFailure(error);
		}
	}
};
