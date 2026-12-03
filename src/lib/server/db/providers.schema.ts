import { foreignKey, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { issues, workspaces } from './workspace.schema';

export type SlackMessage = { teamId: string; slackTeam: string; channel: string; timestamp: string; text: string; thread?: string };
export type SlackRequestLink = Pick<SlackMessage, 'slackTeam' | 'channel' | 'teamId'> & { requestId: string; thread: string };
export type PullRequestState = 'open' | 'in_review' | 'closed' | 'merged';
export type GitHubPullRequest = {
	installationId: string; repositoryId: string; repository: string; number: number; keys: number[];
	url: string; state: PullRequestState; updated: string;
};

export const providerDeliveries = pgTable('provider_deliveries', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull().references(() => workspaces.id),
	provider: text().$type<'slack' | 'github' | 'slack_link'>().notNull(),
	deliveryId: text('delivery_id').notNull(),
	payload: jsonb().$type<SlackMessage | GitHubPullRequest | SlackRequestLink>(),
	status: text().$type<'pending' | 'processed' | 'failed' | 'sending' | 'uncertain'>().notNull().default('pending'),
	attempts: integer().notNull().default(0),
	nextAttempt: timestamp('next_attempt', { withTimezone: true }).notNull().defaultNow(),
	result: text(),
	providerReference: text('provider_reference'),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, (table) => [
	unique('provider_deliveries_workspace_key').on(table.workspaceId, table.provider, table.deliveryId),
	index('provider_deliveries_queue').on(table.workspaceId, table.status, table.nextAttempt)
]);

export const githubLinks = pgTable('github_links', {
	id: uuid().defaultRandom().primaryKey(),
	workspaceId: uuid('workspace_id').notNull(),
	issueId: uuid('issue_id').notNull(),
	repositoryId: text('repository_id').notNull(),
	repository: text().notNull(),
	number: integer().notNull(),
	url: text().notNull(),
	state: text().$type<PullRequestState>().notNull(),
	providerUpdated: timestamp('provider_updated', { withTimezone: true }).notNull()
}, (table) => [
	unique('github_links_pull_request').on(table.workspaceId, table.repositoryId, table.number),
	index('github_links_issue').on(table.workspaceId, table.issueId),
	foreignKey({ name: 'github_links_issue_in_workspace', columns: [table.workspaceId, table.issueId], foreignColumns: [issues.workspaceId, issues.id] })
]);
