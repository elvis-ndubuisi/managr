import { z } from 'zod';
import { GITHUB_WEBHOOK_SECRET, MANAGR_PROVIDERS } from '$app/env/private';
import { enqueueDelivery } from '#lib/server/provider-deliveries.ts';
import { readGithubPullRequest, webhookBody } from '#lib/server/provider-webhooks.ts';
import { findWorkspace } from '#lib/server/workspace.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const config = MANAGR_PROVIDERS.github;
	if (!config || !GITHUB_WEBHOOK_SECRET) return new Response(null, { status: 404 });
	const raw = await webhookBody(request, 1_000_000);
	if (!raw) return new Response(null, { status: 413 });
	const pullRequest = readGithubPullRequest(request.headers, raw, GITHUB_WEBHOOK_SECRET);
	if (pullRequest === 'unsupported') return new Response(null, { status: 204 });
	if (!pullRequest) return new Response(null, { status: 401 });
	if (config.installation !== pullRequest.installationId || !config.repositories.includes(pullRequest.repositoryId)) {
		return new Response(null, { status: 403 });
	}
	const delivery = z.guid().safeParse(request.headers.get('x-github-delivery'));
	if (!delivery.success) return new Response(null, { status: 400 });
	const workspace = await findWorkspace();
	if (!workspace) return new Response(null, { status: 503 });
	await enqueueDelivery(workspace.id, 'github', delivery.data, pullRequest);
	return new Response(null, { status: 202 });
};
