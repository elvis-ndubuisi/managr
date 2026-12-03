import { error, fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { getProject, listMilestones, listProjectIssues, readPlanningInput, saveMilestone, updateProject } from '#lib/server/projects.ts';
import { InvalidInput, isUuid, optionalUuid } from '#lib/server/form-input.ts';

export const load: PageServerLoad = async ({ locals, params }) => {
	const { workspace } = await requireWorkspace(locals);
	if (!isUuid(params.id)) error(404, 'Project not found.');
	const [project, milestones, issues] = await Promise.all([
		getProject(workspace.id, params.id), listMilestones(workspace.id, params.id), listProjectIssues(workspace.id, params.id)
	]);
	if (!project) error(404, 'Project not found.');
	return { project, milestones, issues };
};

export const actions: Actions = {
	update: async ({ locals, params, request }) => {
		const { workspace } = await requireWorkspace(locals);
		if (!isUuid(params.id)) error(404, 'Project not found.');
		try {
			if (!await updateProject(workspace.id, params.id, readPlanningInput(await request.formData()))) error(404, 'Project not found.');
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
