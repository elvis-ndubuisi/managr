import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { datedMilestones, listProjects, projectFormChoices, readProjectInput, saveProject } from '#lib/server/projects.ts';
import { timelinePeriod } from '#lib/features/roadmap/timeline.ts';
import { InvalidInput } from '#lib/server/form-input.ts';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { workspace } = await requireWorkspace(locals);
	const timeline = url.searchParams.get('view') === 'timeline';
	const [projects, choices, milestones] = await Promise.all([
		listProjects(workspace.id), projectFormChoices(workspace.id), timeline ? datedMilestones(workspace.id) : []
	]);
	return { projects, choices, milestones, timeline, period: timelinePeriod(url.searchParams.get('scale'), url.searchParams.get('month')) };
};

export const actions: Actions = {
	create: async ({ locals, request }) => {
		const { workspace } = await requireWorkspace(locals);
		try {
			const id = await saveProject(workspace.id, null, readProjectInput(await request.formData()));
			redirect(303, `/projects/${id}`);
		} catch (error) {
			if (error instanceof InvalidInput) return fail(400, { message: error.message });
			throw error;
		}
	}
};
