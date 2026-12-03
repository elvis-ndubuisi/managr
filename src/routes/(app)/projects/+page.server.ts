import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { createProject, listProjects, readPlanningInput } from '#lib/server/projects.ts';
import { InvalidInput } from '#lib/server/form-input.ts';

export const load: PageServerLoad = async ({ locals }) => {
	const { workspace } = await requireWorkspace(locals);
	return { projects: await listProjects(workspace.id) };
};

export const actions: Actions = {
	create: async ({ locals, request }) => {
		const { workspace } = await requireWorkspace(locals);
		try {
			const id = await createProject(workspace.id, readPlanningInput(await request.formData()));
			redirect(303, `/projects/${id}`);
		} catch (error) {
			if (error instanceof InvalidInput) return fail(400, { message: error.message });
			throw error;
		}
	}
};
