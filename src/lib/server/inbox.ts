import { and, desc, eq, isNull, or } from 'drizzle-orm';
import { db, type Transaction } from './db';
import { inboxItems, issues, requests } from './db/schema';

export async function notifyInbox(transaction: Transaction, item: Omit<typeof inboxItems.$inferInsert, 'recipientId'>,
	recipientId: string | null | undefined, actorId: string) {
	if (recipientId && recipientId !== actorId) await transaction.insert(inboxItems).values({ ...item, recipientId }).onConflictDoNothing();
}

export function listInbox(workspaceId: string, recipientId: string) {
	return db.select({
		id: inboxItems.id, kind: inboxItems.kind, read: inboxItems.read, createdAt: inboxItems.createdAt,
		issueId: inboxItems.issueId, requestId: inboxItems.requestId, issueTitle: issues.title, requestTitle: requests.title
	}).from(inboxItems).leftJoin(issues, eq(inboxItems.issueId, issues.id)).leftJoin(requests, eq(inboxItems.requestId, requests.id))
		.where(and(eq(inboxItems.workspaceId, workspaceId), eq(inboxItems.recipientId, recipientId),
			or(isNull(inboxItems.issueId), isNull(issues.archivedAt)))).orderBy(desc(inboxItems.createdAt)).limit(100);
}

export async function readInboxItem(workspaceId: string, recipientId: string, id: string) {
	const [item] = await db.update(inboxItems).set({ read: true }).where(and(eq(inboxItems.workspaceId, workspaceId),
		eq(inboxItems.recipientId, recipientId), eq(inboxItems.id, id))).returning({ issueId: inboxItems.issueId, requestId: inboxItems.requestId });
	return item;
}
