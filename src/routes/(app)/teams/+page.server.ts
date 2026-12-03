import type { Actions, PageServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { changeTeamMembership, createTeam, isWorkspaceAdmin, joinedTeamIds, listTeams, renameTeam, requireWorkspaceAdmin } from '#lib/server/teams.ts';
import { field, parseInput } from '#lib/server/form-input.ts';
import { issueFailure } from '#lib/server/issue-actions.ts';
import { z } from 'zod';

export const load: PageServerLoad = async ({ locals }) => {
	const { workspace, member } = await requireWorkspace(locals);
	const [teams, joined] = await Promise.all([listTeams(workspace.id), joinedTeamIds(workspace.id, member.id)]);
	return { teams, joined, canManage: isWorkspaceAdmin(member) };
};

export const actions: Actions = {
	create: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		requireWorkspaceAdmin(member);
		try {
			await createTeam(workspace.id, await request.formData());
			return { saved: true };
		} catch (failure) { return issueFailure(failure); }
	},
	rename: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		requireWorkspaceAdmin(member);
		try {
			const form = await request.formData();
			await renameTeam(workspace.id, field(form, 'teamId'), field(form, 'name'));
			return { saved: true };
		} catch (failure) { return issueFailure(failure); }
	},
	membership: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		try {
			const form = await request.formData();
			const operation = parseInput(z.enum(['join', 'leave']), field(form, 'operation'));
			await changeTeamMembership(workspace.id, field(form, 'teamId'), member.id, operation === 'join');
			return { saved: true };
		} catch (failure) { return issueFailure(failure); }
	}
};
