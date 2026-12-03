import { MANAGR_PROVIDERS, SLACK_SIGNING_SECRET } from '$app/env/private';
import { enqueueDelivery } from '#lib/server/provider-deliveries.ts';
import { normalizeSlackMessage, readSlackMessage, webhookBody } from '#lib/server/provider-webhooks.ts';
import { findWorkspace } from '#lib/server/workspace.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const config = MANAGR_PROVIDERS.slack;
	if (!config || !SLACK_SIGNING_SECRET) return new Response(null, { status: 404 });
	const raw = await webhookBody(request, 128_000);
	if (!raw) return new Response(null, { status: 413 });
	const message = readSlackMessage(request.headers, raw, SLACK_SIGNING_SECRET);
	if (!message || message.team.id !== config.workspace) return new Response(null, { status: 401 });
	const team = config.channels[message.channel.id];
	if (!team) return new Response(null, { status: 403 });
	const workspace = await findWorkspace();
	if (!workspace) return new Response(null, { status: 503 });
	const normalized = normalizeSlackMessage(message, team);
	await enqueueDelivery(workspace.id, 'slack', [normalized.slackTeam, normalized.channel, normalized.timestamp].join('/'), normalized);
	return new Response(null, { status: 200 });
};
