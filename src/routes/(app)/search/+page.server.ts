import { error } from '@sveltejs/kit';
import { z } from 'zod';
import { searchWorkspace } from '#lib/server/search.ts';
import { listTeams } from '#lib/server/teams.ts';
import { requireWorkspace } from '#lib/server/workspace.ts';
import type { PageServerLoad } from './$types';

const searchInput = z.object({ q: z.string().trim().max(200), team: z.guid().nullable(), page: z.coerce.number().int().min(1).max(200) });

export const load: PageServerLoad = async ({ locals, url }) => {
	const { workspace } = await requireWorkspace(locals);
	const input = searchInput.safeParse({
		q: url.searchParams.get('q') ?? '', team: url.searchParams.get('team') || null, page: url.searchParams.get('page') ?? '1'
	});
	if (!input.success) error(400, 'Enter a search of up to 200 characters and a valid page.');
	const { q, team, page } = input.data;
	const teams = await listTeams(workspace.id);
	if (team && !teams.some(({ id }) => id === team)) error(404, 'Team not found.');
	const results = q ? await searchWorkspace(workspace.id, q, team, page) : { issues: [], projects: [], hasNext: false };
	return { q, team, page, teams, results };
};
