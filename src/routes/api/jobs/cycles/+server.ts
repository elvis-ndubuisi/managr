import { timingSafeEqual } from 'node:crypto';
import { CYCLE_JOB_SECRET } from '$app/env/private';
import { advanceWorkspaceCycles } from '#lib/server/cycles.ts';
import { pruneIssueSync } from '#lib/server/issue-sync.ts';
import { findWorkspace } from '#lib/server/workspace.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const expected = Buffer.from(`Bearer ${CYCLE_JOB_SECRET}`);
	const supplied = Buffer.from(request.headers.get('authorization') ?? '');
	if (CYCLE_JOB_SECRET.length < 32 || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
		return new Response(null, { status: 401 });
	}
	const workspace = await findWorkspace();
	if (!workspace) return new Response(null, { status: 503 });
	await advanceWorkspaceCycles(workspace.id);
	await pruneIssueSync(workspace.id);
	return new Response(null, { status: 204 });
};
