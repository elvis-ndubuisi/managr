import { error } from '@sveltejs/kit';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { getTeam } from '#lib/server/teams.ts';
import { InvalidInput } from '#lib/server/form-input.ts';
import { savedIssueViews } from '#lib/server/issue-views.ts';
import { advanceCycles } from '#lib/server/cycles.ts';
import { issueChoices } from '#lib/server/issues.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const { workspace, member } = await requireWorkspace(locals);
	try {
		const team = await getTeam(workspace.id, params.id);
		await advanceCycles(workspace.id, team.id);
		const [choices, views] = await Promise.all([issueChoices(workspace.id), savedIssueViews(workspace.id, member.id)]);
		return {
			team,
			activeCycle: choices.activeCycles.find(({ teamId }) => teamId === team.id),
			projects: choices.projects.filter(({ teamIds }) => teamIds.includes(team.id)),
			views: views.filter((view) => view.teamId === team.id)
		};
	} catch (failure) {
		if (failure instanceof InvalidInput) error(404, 'Team not found.');
		throw failure;
	}
};
