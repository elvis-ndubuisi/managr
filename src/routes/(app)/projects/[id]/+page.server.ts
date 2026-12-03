import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { getProject, listMilestones, listProjectIssues, participatingTeams, projectFormChoices, readPlanningInput, readProjectInput, saveMilestone, saveProject } from '#lib/server/projects.ts';
import { teamIdSchema } from '#lib/server/teams.ts';
import { InvalidInput, isUuid, optionalUuid } from '#lib/server/form-input.ts';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { workspace } = await requireWorkspace(locals);
	if (!isUuid(params.id)) error(404, 'Project not found.');
	const [project, milestones, teams, choices] = await Promise.all([
		getProject(workspace.id, params.id), listMilestones(workspace.id, params.id), participatingTeams(workspace.id, params.id), projectFormChoices(workspace.id)
	]);
	if (!project) error(404, 'Project not found.');
	const selected = teamIdSchema.safeParse(url.searchParams.get('team'));
	const team = selected.success ? teams.find(({ id }) => id === selected.data) : undefined;
	return { project, milestones, issues: await listProjectIssues(workspace.id, params.id, team?.id), team, teams, choices };
};

export const actions: Actions = {
	update: async ({ locals, params, request }) => {
		const { workspace } = await requireWorkspace(locals);
		if (!isUuid(params.id)) error(404, 'Project not found.');
		try {
			if (!await saveProject(workspace.id, params.id, readProjectInput(await request.formData()))) error(404, 'Project not found.');
			return { saved: true };
		} catch (error) {
			if (error instanceof InvalidInput) return fail(400, { message: error.message });
			throw error;
		}
	},
	milestone: async ({ locals, params, request }) => {
		const { workspace } = await requireWorkspace(locals);
		if (!isUuid(params.id) || !await getProject(workspace.id, params.id)) error(404, 'Project not found.');
		try {
			const form = await request.formData();
			if (!await saveMilestone(workspace.id, params.id, optionalUuid(form, 'id'), readPlanningInput(form))) error(404, 'Milestone not found.');
			return { saved: true };
		} catch (error) {
			if (error instanceof InvalidInput) return fail(400, { message: error.message });
			throw error;
		}
	}
};
