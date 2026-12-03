import { error, redirect } from '@sveltejs/kit';
import { issueFailure } from '#lib/server/issue-actions.ts';
import { listRequests, submitRequest } from '#lib/server/requests.ts';
import { listTeams, teamIdSchema } from '#lib/server/teams.ts';
import { requireWorkspace } from '#lib/server/workspace.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { workspace } = await requireWorkspace(locals);
	const teamChoices = await listTeams(workspace.id);
	const team = url.searchParams.get('team');
	if (team && (!teamIdSchema.safeParse(team).success || !teamChoices.some(({ id }) => id === team))) error(404, 'Team not found.');
	return { requests: await listRequests(workspace.id, team ?? undefined), team, teamChoices };
};

export const actions: Actions = {
	create: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		let id: string;
		try { id = await submitRequest(workspace.id, member.id, await request.formData()); }
		catch (failure) { return issueFailure(failure); }
		redirect(303, '/requests/' + id);
	}
};
