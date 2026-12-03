import { createHash } from 'node:crypto';
import { and, asc, eq, gt, lt, sql } from 'drizzle-orm';
import { json } from '@sveltejs/kit';
import { replayWindowMs, syncProtocol, type SyncMutation } from '#lib/features/sync/protocol.ts';
import { db, type DatabaseReader } from './db';
import { issueMutationReceipts, issues, syncEvents, syncHeads } from './db/schema';
import { issueRelationsPage } from './issue-relations';
import { getIssueThread } from './issue-thread';
import { InvalidInput } from './form-input';
import { getIssue, IssueConflict, issueChoices, listIssues, writeIssueInTransaction } from './issues';
import { findWorkspace } from './workspace';

const consistentRead = { isolationLevel: 'repeatable read', accessMode: 'read only' } as const;
const changeBatchSize = 100;

export function syncResponse(body: Record<string, unknown>, status = 200) {
	return json({ protocol: syncProtocol, ...body }, { status, headers: { 'cache-control': 'no-store' } });
}

export async function syncAccess(locals: App.Locals) {
	if (!locals.user) return { response: syncResponse({ outcome: locals.accessRevoked ? 'revoked' : 'sign_in_required' }, 401) };
	const workspace = await findWorkspace();
	if (!workspace) return { response: syncResponse({ outcome: 'unavailable' }, 503) };
	return { workspaceId: workspace.id, memberId: locals.user.id };
}

async function head(workspaceId: string, reader: DatabaseReader) {
	const [row] = await reader.select({ cursor: syncHeads.cursor }).from(syncHeads).where(eq(syncHeads.workspaceId, workspaceId));
	return row?.cursor ?? 0n;
}

export async function syncHead(workspaceId: string) {
	return String(await head(workspaceId, db));
}

export function issueSnapshot(workspaceId: string, memberId: string) {
	return db.transaction(async (transaction) => {
		const cursor = await head(workspaceId, transaction);
		const [issues, choices] = await Promise.all([
			listIssues(workspaceId, memberId, {}, transaction), issueChoices(workspaceId, transaction)
		]);
		return { workspaceId, memberId, cursor: String(cursor), issues, choices };
	}, consistentRead);
}

export function offlineIssueDetail(workspaceId: string, issueId: string) {
	return db.transaction(async (transaction) => {
		const issue = await getIssue(workspaceId, issueId, transaction);
		if (!issue) return null;
		const [thread, relations] = await Promise.all([
			getIssueThread(workspaceId, issueId, transaction), issueRelationsPage(workspaceId, issueId, transaction)
		]);
		return { issue, ...thread, related: relations.related };
	}, consistentRead);
}

export function issueChanges(workspaceId: string, memberId: string, after: bigint) {
	return db.transaction(async (transaction) => {
		const cursor = await head(workspaceId, transaction);
		const events = await transaction.select().from(syncEvents).where(and(
			eq(syncEvents.workspaceId, workspaceId), gt(syncEvents.cursor, after)
		)).orderBy(asc(syncEvents.cursor)).limit(changeBatchSize);
		if (after > cursor || (after < cursor && events[0]?.cursor !== after + 1n) ||
			events.some((event, index) => event.cursor !== after + BigInt(index + 1))) return { outcome: 'snapshot_required' };
		const issueIds = events.flatMap((event) => event.kind === 'issue' && event.issueId ? [event.issueId] : []);
		const issues = issueIds.length ? await listIssues(workspaceId, memberId, {}, transaction, issueIds) : [];
		return {
			outcome: 'changes', cursor: String(events.at(-1)?.cursor ?? after), head: String(cursor),
			events: events.map(({ cursor, kind, issueId }) => ({ cursor: String(cursor), kind, issueId })),
			issues
		};
	}, consistentRead);
}

export async function pruneIssueSync(workspaceId: string) {
	const cutoff = new Date(Date.now() - replayWindowMs - 86_400_000);
	await db.transaction(async (transaction) => {
		await transaction.delete(issueMutationReceipts).where(and(eq(issueMutationReceipts.workspaceId, workspaceId),
			lt(issueMutationReceipts.createdAt, cutoff)));
		await transaction.execute(sql`delete from ${syncEvents}
			where ${syncEvents.workspaceId} = ${workspaceId} and ${syncEvents.cursor} < coalesce(
				(select min(cursor) from workspace_sync_events where workspace_id = ${workspaceId} and created_at >= ${cutoff.toISOString()}::timestamptz),
				(select cursor + 1 from workspace_sync_heads where workspace_id = ${workspaceId})
			)`);
	});
}

export async function replayIssueMutation(workspaceId: string, memberId: string, mutation: SyncMutation) {
	const { mutationId, issueId, baseVersion, patch } = mutation;
	const fingerprint = createHash('sha256').update(JSON.stringify([issueId, baseVersion, patch])).digest('hex');
	const key = and(eq(issueMutationReceipts.workspaceId, workspaceId), eq(issueMutationReceipts.memberId, memberId),
		eq(issueMutationReceipts.mutationId, mutationId));
	const receipt = await db.transaction(async (transaction) => {
		const [inserted] = await transaction.insert(issueMutationReceipts).values({ workspaceId, memberId, mutationId, fingerprint })
			.onConflictDoNothing().returning({ mutationId: issueMutationReceipts.mutationId });
		if (!inserted) {
			const [existing] = await transaction.select().from(issueMutationReceipts).where(key);
			if (existing?.fingerprint !== fingerprint) return { outcome: 'invalid' as const, message: 'This edit ID is already in use.', replayed: false };
			if (!existing.result) throw new Error('The mutation receipt is missing its outcome.');
			return { ...existing.result, replayed: true };
		}

		let result: NonNullable<typeof issueMutationReceipts.$inferSelect.result>;
		try {
			const choices = patch.assigneeId ? await issueChoices(workspaceId, transaction) : undefined;
			const applied = await writeIssueInTransaction(transaction, workspaceId, memberId, issueId, baseVersion, patch, choices);
			if (applied) {
				const [record] = await transaction.select({ version: issues.version }).from(issues)
					.where(and(eq(issues.workspaceId, workspaceId), eq(issues.id, issueId)));
				result = { outcome: 'applied', appliedVersion: record.version };
			} else result = { outcome: 'conflict', message: 'This issue is unavailable.' };
		} catch (error) {
			if (!(error instanceof IssueConflict || error instanceof InvalidInput)) throw error;
			result = { outcome: error instanceof IssueConflict ? 'conflict' : 'invalid', message: error.message };
		}
		await transaction.update(issueMutationReceipts).set({ result }).where(key);
		return { ...result, replayed: false };
	});
	return { ...receipt, issue: (await getIssue(workspaceId, issueId)) ?? null };
}
