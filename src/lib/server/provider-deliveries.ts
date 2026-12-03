import { and, asc, desc, eq, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { MANAGR_PROVIDERS, SLACK_BOT_TOKEN } from '$app/env/private';
import { db, type Transaction } from './db';
import { githubLinks, issues, providerDeliveries, type GitHubPullRequest, type SlackMessage, type SlackRequestLink } from './db/schema';
import { InvalidInput } from './form-input';
import { deliverSlackRequestLinks } from './slack-request-links';
import { recordRequest } from './requests';

type Delivery = typeof providerDeliveries.$inferSelect;

export async function enqueueDelivery(workspaceId: string, provider: Delivery['provider'], deliveryId: string, payload: NonNullable<Delivery['payload']>) {
	await db.insert(providerDeliveries).values({ workspaceId, provider, deliveryId, payload }).onConflictDoNothing();
}

export function listProviderDeliveries(workspaceId: string) {
	return db.select({ id: providerDeliveries.id, provider: providerDeliveries.provider, status: providerDeliveries.status,
		attempts: providerDeliveries.attempts, result: providerDeliveries.result, providerReference: providerDeliveries.providerReference, createdAt: providerDeliveries.createdAt })
		.from(providerDeliveries).where(eq(providerDeliveries.workspaceId, workspaceId)).orderBy(desc(providerDeliveries.createdAt)).limit(100);
}

export async function retryDelivery(workspaceId: string, id: string, confirmed = false) {
	const [row] = await db.update(providerDeliveries).set({ status: 'pending', attempts: 0, nextAttempt: new Date(), result: null })
		.where(and(eq(providerDeliveries.workspaceId, workspaceId), eq(providerDeliveries.id, id), or(eq(providerDeliveries.status, 'failed'), confirmed ? eq(providerDeliveries.status, 'uncertain') : undefined)))
		.returning({ id: providerDeliveries.id });
	return Boolean(row);
}

export function issuePullRequests(workspaceId: string, issueId: string) {
	return db.select().from(githubLinks).where(and(eq(githubLinks.workspaceId, workspaceId), eq(githubLinks.issueId, issueId)))
		.orderBy(desc(githubLinks.providerUpdated));
}

async function processSlack(transaction: Transaction, workspaceId: string, message: SlackMessage) {
	const slack = MANAGR_PROVIDERS.slack;
	if (!slack || slack.workspace !== message.slackTeam || slack.channels[message.channel] !== message.teamId) {
		throw new InvalidInput('Slack channel mapping is no longer active.');
	}
	const source = new URL('https://' + slack.domain + '.slack.com/archives/' + message.channel + '/p' + message.timestamp.replace('.', ''));
	if (message.thread && message.thread !== message.timestamp) {
		source.searchParams.set('thread_ts', message.thread);
		source.searchParams.set('cid', message.channel);
	}
	const title = message.text.split('\n')[0].trim().slice(0, 160) || 'Slack message';
	const id = await recordRequest(transaction, { workspaceId, teamId: message.teamId, type: 'feedback',
		title, context: message.text, sourceUrl: source.toString() });
	if (SLACK_BOT_TOKEN) {
		const payload: SlackRequestLink = { requestId: id, channel: message.channel, teamId: message.teamId,
			slackTeam: message.slackTeam, thread: message.thread ?? message.timestamp };
		await transaction.insert(providerDeliveries).values({ workspaceId, provider: 'slack_link', deliveryId: id, payload });
	}
	return '/requests/' + id;
}

async function processGithub(transaction: Transaction, workspaceId: string, pull: GitHubPullRequest) {
	const config = MANAGR_PROVIDERS.github;
	if (!config || config.installation !== pull.installationId || !config.repositories.includes(pull.repositoryId)) {
		throw new InvalidInput('GitHub repository is no longer approved.');
	}
	if (pull.keys.length > 1) throw new InvalidInput('The pull request contains multiple issue keys.');
	if (!pull.keys.length) return 'No Managr issue key.';
	const [issue] = await transaction.select({ id: issues.id }).from(issues).where(and(eq(issues.workspaceId, workspaceId),
		eq(issues.number, pull.keys[0]), isNull(issues.archivedAt)));
	if (!issue) throw new InvalidInput('The Managr issue is unavailable.');
	const providerUpdated = new Date(pull.updated);
	await transaction.insert(githubLinks).values({
		workspaceId, issueId: issue.id, repositoryId: pull.repositoryId, repository: pull.repository,
		number: pull.number, url: pull.url, state: pull.state, providerUpdated
	}).onConflictDoUpdate({
		target: [githubLinks.workspaceId, githubLinks.repositoryId, githubLinks.number],
		set: { issueId: issue.id, repository: pull.repository, url: pull.url, state: pull.state, providerUpdated },
		setWhere: sql`${githubLinks.providerUpdated} < ${pull.updated}::timestamptz
			or (${githubLinks.providerUpdated} = ${pull.updated}::timestamptz and ${githubLinks.state} = 'open' and ${pull.state} <> 'open')`
	});
	return '/issues/' + issue.id;
}

export async function processProviderDeliveries(workspaceId: string) {
	let count = 0;
	for (let index = 0; index < 25; index++) {
		const processed = await db.transaction(async (transaction) => {
			const [row] = await transaction.select().from(providerDeliveries).where(and(eq(providerDeliveries.workspaceId, workspaceId),
				eq(providerDeliveries.status, 'pending'), ne(providerDeliveries.provider, 'slack_link'), lte(providerDeliveries.nextAttempt, new Date())))
				.orderBy(asc(providerDeliveries.nextAttempt)).limit(1).for('update', { skipLocked: true });
			if (!row?.payload) return false;
			const scope = eq(providerDeliveries.id, row.id);
			try {
				const result = await transaction.transaction((savepoint) => row.provider === 'slack'
					? processSlack(savepoint, workspaceId, row.payload as SlackMessage)
					: processGithub(savepoint, workspaceId, row.payload as GitHubPullRequest));
				await transaction.update(providerDeliveries).set({ status: 'processed', result, payload: null, attempts: row.attempts + 1 }).where(scope);
			} catch (error) {
				const attempts = row.attempts + 1;
				const terminal = error instanceof InvalidInput || attempts >= 5;
				await transaction.update(providerDeliveries).set({
					attempts, status: terminal ? 'failed' : 'pending',
					result: error instanceof InvalidInput ? error.message : 'Delivery processing failed.',
					nextAttempt: new Date(Date.now() + 60_000 * (2 ** (attempts - 1)))
				}).where(scope);
			}
			return true;
		});
		if (!processed) break;
		count++;
	}
	return count + await deliverSlackRequestLinks(workspaceId);
}
