import { error, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { field } from '#lib/server/form-input.ts';
import { listInbox, readInboxItem } from '#lib/server/inbox.ts';
import { requireWorkspace } from '#lib/server/workspace.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { workspace, member } = await requireWorkspace(locals);
	return { items: await listInbox(workspace.id, member.id) };
};

export const actions: Actions = {
	open: async ({ locals, request }) => {
		const { workspace, member } = await requireWorkspace(locals);
		const id = z.guid().safeParse(field(await request.formData(), 'id'));
		if (!id.success) error(404, 'Inbox item not found.');
		const item = await readInboxItem(workspace.id, member.id, id.data);
		if (!item) error(404, 'Inbox item not found.');
		redirect(303, item.issueId ? '/issues/' + item.issueId : '/requests/' + item.requestId);
	}
};
