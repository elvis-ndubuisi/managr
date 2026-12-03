import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db, type DatabaseReader } from './db';
import { issueActivity, issueComments, issues, user } from './db/schema';
import { notifyInbox } from './inbox';
import { InvalidInput, optionalUuidSchema, parseForm } from './form-input';

const commentError = 'Enter a comment between 1 and 10,000 characters.';
const commentSchema = z.object({
	body: z.string().min(1, commentError).max(10_000, commentError),
	parentId: optionalUuidSchema
});

export function readComment(form: FormData) {
	return parseForm(commentSchema, form);
}

export async function addComment(workspaceId: string, issueId: string, authorId: string, comment: ReturnType<typeof readComment>) {
	return db.transaction(async (transaction) => {
		const [issue] = await transaction.select({ id: issues.id }).from(issues)
			.where(and(eq(issues.workspaceId, workspaceId), eq(issues.id, issueId), isNull(issues.archivedAt))).for('update');
		if (!issue) return false;
		let recipient: string | null = null;
		if (comment.parentId) {
			const [parent] = await transaction.select({ authorId: issueComments.authorId }).from(issueComments)
				.where(and(eq(issueComments.workspaceId, workspaceId), eq(issueComments.issueId, issueId), eq(issueComments.id, comment.parentId)));
			if (!parent) throw new InvalidInput('This comment is no longer available.');
			recipient = parent.authorId;
		}
		const [event] = await transaction.insert(issueComments).values({ ...comment, workspaceId, issueId, authorId }).returning({ id: issueComments.id });
		await notifyInbox(transaction, { eventId: event.id, workspaceId, issueId, kind: 'reply' }, recipient, authorId);
		return true;
	});
}

export async function getIssueThread(workspaceId: string, issueId: string, reader: DatabaseReader = db) {
	const [comments, activity] = await Promise.all([
		reader.select({ id: issueComments.id, body: issueComments.body, parentId: issueComments.parentId, createdAt: issueComments.createdAt, author: user.name })
			.from(issueComments).leftJoin(user, eq(issueComments.authorId, user.id))
			.where(and(eq(issueComments.workspaceId, workspaceId), eq(issueComments.issueId, issueId)))
			.orderBy(asc(issueComments.createdAt), asc(issueComments.id)),
		reader.select({ id: issueActivity.id, changes: issueActivity.changes, createdAt: issueActivity.createdAt, actor: user.name })
			.from(issueActivity).leftJoin(user, eq(issueActivity.actorId, user.id))
			.where(and(eq(issueActivity.workspaceId, workspaceId), eq(issueActivity.issueId, issueId)))
			.orderBy(desc(issueActivity.createdAt), desc(issueActivity.id))
	]);
	return { comments, activity };
}
