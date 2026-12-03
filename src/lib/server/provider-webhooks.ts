import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { slackId } from './provider-config';
import type { GitHubPullRequest, SlackMessage } from './db/providers.schema';

function matches(expected: string, supplied: string | null) {
	if (!supplied || supplied.length !== expected.length) return false;
	const expectedBytes = Buffer.from(expected);
	const suppliedBytes = Buffer.from(supplied);
	return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

export function validProviderJob(secret: string, authorization: string | null) {
	return secret.length >= 32 && matches('Bearer ' + secret, authorization);
}

export async function webhookBody(request: Request, limit: number) {
	const stream = request.body?.getReader();
	if (!stream) return;
	const pieces: Uint8Array[] = [];
	let length = 0;
	try {
		for (;;) {
			const { value, done } = await stream.read();
			if (done) break;
			length += value.byteLength;
			if (length > limit) { await stream.cancel(); return; }
			pieces.push(value);
		}
		return Buffer.concat(pieces);
	} finally { stream.releaseLock(); }
}

const slackTimestamp = z.string().regex(/^\d{10}\.\d{6}$/);
const slackShortcut = z.object({
	type: z.literal('message_action'),
	callback_id: z.literal('managr_request'),
	team: z.object({ id: slackId }),
	channel: z.object({ id: slackId }),
	message: z.object({ ts: slackTimestamp, thread_ts: slackTimestamp.optional(), text: z.string().trim().min(1).max(40_000) })
});

export function readSlackMessage(headers: Headers, raw: Buffer, secret: string, now = Date.now()) {
	const timestamp = headers.get('x-slack-request-timestamp');
	if (!timestamp || !/^\d{10}$/.test(timestamp) || Math.abs(now / 1_000 - Number(timestamp)) > 300) return;
	const signature = createHmac('sha256', secret).update('v0:' + timestamp + ':').update(raw).digest('hex');
	if (!matches('v0=' + signature, headers.get('x-slack-signature'))) return;
	const form = new URLSearchParams(raw.toString('utf8'));
	try {
		const parsed = slackShortcut.safeParse(JSON.parse(form.get('payload') ?? ''));
		return parsed.success ? parsed.data : undefined;
	} catch { return; }
}

export function normalizeSlackMessage(parsed: NonNullable<ReturnType<typeof readSlackMessage>>, teamId: string): SlackMessage {
	return { teamId, slackTeam: parsed.team.id, channel: parsed.channel.id, timestamp: parsed.message.ts,
		text: parsed.message.text.slice(0, 20_000), thread: parsed.message.thread_ts };
}

const pullRequest = z.object({
	installation: z.object({ id: z.number().int().positive() }),
	repository: z.object({ id: z.number().int().positive(), full_name: z.string().regex(/^[\w.-]+\/[\w.-]+$/).max(250) }),
	pull_request: z.object({
		number: z.number().int().positive().max(2147483647), title: z.string().max(1_000),
		body: z.string().nullable(), html_url: z.url({ hostname: /^github\.com$/, protocol: /^https$/ }),
		state: z.enum(['open', 'closed']), merged: z.boolean().optional(), updated_at: z.iso.datetime(),
		merged_at: z.iso.datetime().nullable().optional(), requested_reviewers: z.array(z.unknown()).optional()
	}),
	review: z.object({ submitted_at: z.iso.datetime() }).optional()
});

export function readGithubPullRequest(headers: Headers, raw: Buffer, secret: string): GitHubPullRequest | 'unsupported' | undefined {
	const signature = createHmac('sha256', secret).update(raw).digest('hex');
	if (!matches('sha256=' + signature, headers.get('x-hub-signature-256'))) return;
	const event = headers.get('x-github-event');
	if (event !== 'pull_request' && event !== 'pull_request_review') return 'unsupported';
	let body: unknown;
	try { body = JSON.parse(raw.toString('utf8')); } catch { return; }
	const parsed = pullRequest.safeParse(body);
	if (!parsed.success) return;
	const { installation, repository, pull_request: pr, review } = parsed.data;
	const keys = [...new Set([...((pr.title + '\n' + (pr.body ?? '')).matchAll(/\bMNG-([1-9]\d{0,9})\b/gi))]
		.map((match) => Number(match[1])).filter((key) => key <= 2147483647))];
	const url = 'https://github.com/' + repository.full_name + '/pull/' + pr.number;
	if (pr.html_url !== url) return;
	return {
		installationId: String(installation.id), repositoryId: String(repository.id), repository: repository.full_name,
		number: pr.number, keys, url,
		state: pr.merged || pr.merged_at ? 'merged' : pr.state === 'closed' ? 'closed'
			: review || pr.requested_reviewers?.length ? 'in_review' : 'open',
		updated: review && review.submitted_at > pr.updated_at ? review.submitted_at : pr.updated_at
	};
}
