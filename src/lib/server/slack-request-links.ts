import { and, asc, eq, lte } from 'drizzle-orm';
import { z } from 'zod';
import { MANAGR_PROVIDERS, ORIGIN, SLACK_BOT_TOKEN } from '$app/env/private';
import { db } from './db';
import { providerDeliveries, type SlackRequestLink } from './db/schema';

const resultSchema = z.discriminatedUnion('ok', [
	z.object({ ok: z.literal(true), channel: z.string(), ts: z.string() }),
	z.object({ ok: z.literal(false), error: z.string() })
]);
const uncertainMessage = 'Delivery could not be confirmed. Check the Slack thread before retrying.';
const attemptsLimit = 5;

async function sendRequestLink(link: SlackRequestLink) {
	const config = MANAGR_PROVIDERS.slack;
	if (!SLACK_BOT_TOKEN || !config || config.workspace !== link.slackTeam || config.channels[link.channel] !== link.teamId) {
		return { status: 'failed' as const, result: 'Slack delivery is disabled for this channel.' };
	}
	try {
		const response = await fetch('https://slack.com/api/chat.postMessage', {
			method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5_000),
			headers: { authorization: 'Bearer ' + SLACK_BOT_TOKEN, 'content-type': 'application/json' },
			body: JSON.stringify({
				channel: link.channel, thread_ts: link.thread, text: 'Managr request ' + new URL('/requests/' + link.requestId, ORIGIN),
				unfurl_links: false, unfurl_media: false
			})
		});
		if (response.status === 429) {
			const seconds = Number(response.headers.get('retry-after') ?? '60');
			const retryDelay = Number.isFinite(seconds) ? Math.max(1, Math.min(seconds, 3600)) * 1000 : 60_000;
			return { status: 'pending' as const, result: 'Slack rate limit.', retryDelay };
		}
		if (response.status === 401 || response.status === 403) return { status: 'failed' as const, result: 'Slack did not permit the response.' };
		if (!response.ok) return { status: 'uncertain' as const, result: uncertainMessage };
		const parsed = resultSchema.safeParse(await response.json());
		if (!parsed.success) return { status: 'uncertain' as const, result: uncertainMessage };
		if (parsed.data.ok) {
			return { status: 'processed' as const, result: 'Request link posted to Slack.', providerReference: parsed.data.channel + '/' + parsed.data.ts };
		}
		return { status: 'failed' as const, result: 'Slack rejected the response.' };
	} catch { return { status: 'uncertain' as const, result: uncertainMessage }; }
}

export async function deliverSlackRequestLinks(workspaceId: string) {
	const scope = and(eq(providerDeliveries.workspaceId, workspaceId), eq(providerDeliveries.provider, 'slack_link'));
	await db.update(providerDeliveries).set({ status: 'uncertain', result: uncertainMessage }).where(and(scope,
		eq(providerDeliveries.status, 'sending'), lte(providerDeliveries.nextAttempt, new Date())));
	let delivered = 0;
	for (let index = 0; index < 10; index++) {
		const delivery = await db.transaction(async (transaction) => {
			const [row] = await transaction.select().from(providerDeliveries).where(and(scope,
				eq(providerDeliveries.status, 'pending'), lte(providerDeliveries.nextAttempt, new Date())
			)).orderBy(asc(providerDeliveries.nextAttempt)).limit(1).for('update', { skipLocked: true });
			if (!row?.payload) return;
			const attempts = row.attempts + 1;
			await transaction.update(providerDeliveries).set({ status: 'sending', attempts, nextAttempt: new Date(Date.now() + 30_000) })
				.where(eq(providerDeliveries.id, row.id));
			return { id: row.id, attempts, payload: row.payload as SlackRequestLink };
		});
		if (!delivery) break;
		const { status, result, retryDelay, providerReference } = await sendRequestLink(delivery.payload);
		await db.update(providerDeliveries).set({
			status: status === 'pending' && delivery.attempts >= attemptsLimit ? 'failed' : status,
			result, providerReference, nextAttempt: retryDelay ? new Date(Date.now() + retryDelay) : undefined,
			payload: status === 'processed' ? null : delivery.payload
		}).where(and(eq(providerDeliveries.id, delivery.id), eq(providerDeliveries.attempts, delivery.attempts), eq(providerDeliveries.status, 'sending')));
		delivered++;
	}
	return delivered;
}
