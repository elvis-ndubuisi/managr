import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { availableMembers, requireWorkspace } from '#lib/server/workspace.ts';
import { issueFailure } from '#lib/server/issue-actions.ts';
import { listInitiatives, saveInitiative } from '#lib/server/roadmap.ts';

export const load: PageServerLoad = async ({ locals }) => {
	const { workspace } = await requireWorkspace(locals);
	const [initiatives, members] = await Promise.all([listInitiatives(workspace.id), availableMembers()]);
	return { initiatives, members };
};

export const actions: Actions = {
	create: async ({ locals, request }) => {
		const { workspace } = await requireWorkspace(locals);
		try {
			const id = await saveInitiative(workspace.id, await request.formData());
			redirect(303, `/roadmap/${id}`);
		} catch (failure) { return issueFailure(failure); }
	}
};
