import { fail } from '@sveltejs/kit';
import { advanceCycles, configureCycles, cycleOverview } from '#lib/server/cycles.ts';
import { field, InvalidInput } from '#lib/server/form-input.ts';
import { issueId } from '#lib/server/issue-actions.ts';
import { requireWorkspace } from '#lib/server/workspace.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { workspace } = await requireWorkspace(locals);
	return cycleOverview(workspace.id);
};

export const actions: Actions = {
	configure: async ({ locals, request }) => {
		const { workspace } = await requireWorkspace(locals);
		try {
			await configureCycles(workspace.id, Number(field(await request.formData(), 'cadence')));
			return { saved: true };
		} catch (error) {
			if (error instanceof InvalidInput) return fail(400, { message: error.message });
			throw error;
		}
	},
	close: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		try {
			await advanceCycles(workspace.id, { cycleId: issueId(await request.formData()), memberId: member.id });
			return { saved: true };
		} catch (error) {
			if (error instanceof InvalidInput) return fail(400, { message: error.message });
			throw error;
		}
	}
};
