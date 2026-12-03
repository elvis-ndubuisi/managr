import type { LayoutServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { issueChoices } from '#lib/server/issues.ts';

export const load: LayoutServerLoad = async ({ locals }) => {
	const { workspace, member } = await requireWorkspace(locals);
	return { workspace: { name: workspace.name }, member: { name: member.name }, issueChoices: await issueChoices(workspace.id) };
};
