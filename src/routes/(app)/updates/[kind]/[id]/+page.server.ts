import { error } from '@sveltejs/kit';
import { isUuid } from '#lib/server/form-input.ts';
import { issueFailure } from '#lib/server/issue-actions.ts';
import { listProjectDocuments, listUpdates, saveProgressUpdate, saveProjectDocument, updateMilestones, updateTarget, updateTargets } from '#lib/server/updates.ts';
import { requireWorkspace } from '#lib/server/workspace.ts';
import type { Actions, PageServerLoad } from './$types';

function validateTarget(params: { kind: string; id: string }) {
	const kind = updateTargets.safeParse(params.kind);
	if (!kind.success || !isUuid(params.id)) error(404, 'Record not found.');
	return { kind: kind.data, id: params.id };
}

export const load: PageServerLoad = async ({ locals, params }) => {
	const { workspace, member } = await requireWorkspace(locals);
	const target = validateTarget(params);
	const record = await updateTarget(workspace.id, target.kind, target.id);
	if (!record) error(404, 'Record not found.');
	const [updates, documents, milestones] = await Promise.all([
		listUpdates(workspace.id, target), target.kind === 'project' ? listProjectDocuments(workspace.id, target.id) : [],
		updateMilestones(workspace.id, target.kind, target.id)
	]);
	return { title: record.title, target, updates, documents, milestones, memberId: member.id };
};

export const actions: Actions = {
	publish: async ({ locals, params, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		const { kind, id } = validateTarget(params);
		try {
			await saveProgressUpdate(workspace.id, member.id, kind, id, await request.formData());
			return { saved: true };
		} catch (failure) { return issueFailure(failure); }
	},
	document: async ({ locals, params, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		const { kind, id } = validateTarget(params);
		if (kind !== 'project') error(404, 'Project not found.');
		try {
			await saveProjectDocument(workspace.id, member.id, id, await request.formData());
			return { saved: true };
		} catch (failure) { return issueFailure(failure); }
	}
};
