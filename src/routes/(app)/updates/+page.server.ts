import { listUpdates } from '#lib/server/updates.ts';
import { requireWorkspace } from '#lib/server/workspace.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { workspace } = await requireWorkspace(locals);
	return { updates: await listUpdates(workspace.id) };
};
