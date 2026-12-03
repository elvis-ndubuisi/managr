import type { LayoutServerLoad } from './$types';
import { requireWorkspace } from '#lib/server/workspace.ts';
import { joinedTeamIds } from '#lib/server/teams.ts';
import { issueChoices } from '#lib/server/issues.ts';

export const load: LayoutServerLoad = async ({ locals }) => {
	const { workspace, member } = await requireWorkspace(locals);
	const [choices, joined] = await Promise.all([issueChoices(workspace.id), joinedTeamIds(workspace.id, member.id)]);
	return { workspace: { name: workspace.name }, member: { id: member.id, name: member.name }, issueChoices: choices, joined };
};
