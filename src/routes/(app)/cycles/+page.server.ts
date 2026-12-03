import { error } from '@sveltejs/kit';
import { advanceCycles, configureCycles, cycleOverview } from '#lib/server/cycles.ts';
import { field, InvalidInput } from '#lib/server/form-input.ts';
import { issueFailure, issueId } from '#lib/server/issue-actions.ts';
import { getTeam, isWorkspaceAdmin, requireWorkspaceAdmin } from '#lib/server/teams.ts';
import { requireWorkspace } from '#lib/server/workspace.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { workspace, member } = await requireWorkspace(locals);
	try {
		const team = await getTeam(workspace.id, url.searchParams.get('team'));
		return { ...await cycleOverview(workspace.id, team.id), team, canManage: isWorkspaceAdmin(member) };
	} catch (failure) {
		if (failure instanceof InvalidInput) error(404, failure.message);
		throw failure;
	}
};

export const actions: Actions = {
	configure: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		requireWorkspaceAdmin(member);
		try {
			const form = await request.formData();
			const team = await getTeam(workspace.id, field(form, 'teamId'));
			await configureCycles(workspace.id, team.id, Number(field(form, 'cadence')));
			return { saved: true };
		} catch (failure) { return issueFailure(failure); }
	},
	close: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		requireWorkspaceAdmin(member);
		try {
			const form = await request.formData();
			const team = await getTeam(workspace.id, field(form, 'teamId'));
			await advanceCycles(workspace.id, team.id, { cycleId: issueId(form), memberId: member.id });
			return { saved: true };
		} catch (failure) { return issueFailure(failure); }
	}
};
