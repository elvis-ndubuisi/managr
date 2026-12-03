import { error } from '@sveltejs/kit';
import { z } from 'zod';
import type { Actions, PageServerLoad } from './$types';
import { availableMembers, requireWorkspace } from '#lib/server/workspace.ts';
import { issueFailure } from '#lib/server/issue-actions.ts';
import { changeInitiativeProject, getInitiative, initiativeProjectIds, saveInitiative } from '#lib/server/roadmap.ts';
import { datedMilestones, listProjects } from '#lib/server/projects.ts';
import { isUuid, parseForm, uuidSchema } from '#lib/server/form-input.ts';
import { timelinePeriod } from '#lib/features/roadmap/timeline.ts';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { workspace } = await requireWorkspace(locals);
	if (!isUuid(params.id)) error(404, 'Initiative not found.');
	const timeline = url.searchParams.get('view') === 'timeline';
	const [initiative, ids, projects, members, milestones] = await Promise.all([
		getInitiative(workspace.id, params.id), initiativeProjectIds(workspace.id, params.id), listProjects(workspace.id),
		availableMembers(), timeline ? datedMilestones(workspace.id) : []
	]);
	if (!initiative) error(404, 'Initiative not found.');
	const linked = new Set(ids);
	return {
		initiative, projects: projects.filter(({ id }) => linked.has(id)), available: projects.filter(({ id }) => !linked.has(id)),
		members, milestones: milestones.filter(({ projectId }) => linked.has(projectId)),
		timeline, period: timelinePeriod(url.searchParams.get('scale'), url.searchParams.get('month'))
	};
};

const association = z.object({ projectId: uuidSchema, operation: z.enum(['link', 'unlink']) });

export const actions: Actions = {
	update: async ({ locals, params, request }) => {
		const { workspace } = await requireWorkspace(locals);
		if (!isUuid(params.id)) error(404, 'Initiative not found.');
		try {
			if (!await saveInitiative(workspace.id, await request.formData(), params.id)) error(404, 'Initiative not found.');
			return { saved: true };
		} catch (failure) { return issueFailure(failure); }
	},
	project: async ({ locals, params, request }) => {
		const { workspace } = await requireWorkspace(locals);
		if (!isUuid(params.id)) error(404, 'Initiative not found.');
		try {
			const { projectId, operation } = parseForm(association, await request.formData());
			if (!await changeInitiativeProject(workspace.id, params.id, projectId, operation === 'link')) error(404, 'Initiative not found.');
			return { saved: true };
		} catch (failure) { return issueFailure(failure); }
	}
};
