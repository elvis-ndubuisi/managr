import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { field } from '#lib/server/form-input.ts';
import { listProviderDeliveries, retryDelivery } from '#lib/server/provider-deliveries.ts';
import { requireWorkspaceAdmin } from '#lib/server/teams.ts';
import { requireWorkspace } from '#lib/server/workspace.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { workspace, member } = await requireWorkspace(locals);
	requireWorkspaceAdmin(member);
	return { deliveries: await listProviderDeliveries(workspace.id) };
};

export const actions: Actions = {
	retry: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		requireWorkspaceAdmin(member);
		const form = await request.formData();
		const id = z.guid().safeParse(field(form, 'id'));
		const confirmed = field(form, 'checked') === 'yes';
		if (!id.success || !await retryDelivery(workspace.id, id.data, confirmed)) error(404, 'Failed delivery not found.');
		return { saved: true };
	}
};
