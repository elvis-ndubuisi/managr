import type { LayoutServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { isWorkspaceAdmin, joinedTeamIds } from '#lib/server/teams.ts';
import { issueChoices } from '#lib/server/issues.ts';

export const load: LayoutServerLoad = async ({ locals, setHeaders }) => {
	const { workspace, member } = await requireWorkspace(locals);
	setHeaders({ 'cache-control': 'no-store' });
	const [choices, joined] = await Promise.all([issueChoices(workspace.id), joinedTeamIds(workspace.id, member.id)]);
	return { workspace: { id: workspace.id, name: workspace.name }, member: { id: member.id, name: member.name }, issueChoices: choices, joined, canAdmin: isWorkspaceAdmin(member) };
};
