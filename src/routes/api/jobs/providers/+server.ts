import { PROVIDER_JOB_SECRET } from '$app/env/private';
import { processProviderDeliveries } from '#lib/server/provider-deliveries.ts';
import { validProviderJob } from '#lib/server/provider-webhooks.ts';
import { findWorkspace } from '#lib/server/workspace.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	if (!validProviderJob(PROVIDER_JOB_SECRET, request.headers.get('authorization'))) return new Response(null, { status: 401 });
	const workspace = await findWorkspace();
	if (!workspace) return new Response(null, { status: 503 });
	await processProviderDeliveries(workspace.id);
	return new Response(null, { status: 204 });
};
