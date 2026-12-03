import { and, eq, sql } from 'drizzle-orm';
import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { issueViews, teams, workspaces } from '#lib/server/db/schema.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	const headers = { 'cache-control': 'no-store' };
	let ready = false;
	try {
		const [team] = await db.select({ id: teams.id }).from(teams).innerJoin(workspaces, eq(teams.workspaceId, workspaces.id))
			.where(and(eq(workspaces.slug, 'managr'), eq(teams.isDefault, true))).limit(1);
		if (team) {
			await db.select({ visibility: issueViews.visibility }).from(issueViews).limit(0);
			const [schema] = await db.execute<{ missing: number }>(sql`
				select count(*)::int as missing from unnest(array[
					'public.project_teams', 'public.workspace_sync_heads', 'public.workspace_sync_events', 'public.issue_mutation_receipts',
					'public.requests', 'public.request_activity', 'public.inbox_items', 'public.cycle_reports', 'public.progress_updates',
					'public.project_documents', 'public.provider_deliveries', 'public.github_links'
				]) as required(name)
				where to_regclass(required.name) is null
			`);
			ready = schema?.missing === 0;
		}
	} catch {
		ready = false;
	}
	return json({ ready }, { status: ready ? 200 : 503, headers });
};
