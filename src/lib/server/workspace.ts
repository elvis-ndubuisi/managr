import { error, redirect } from '@sveltejs/kit';
import { asc, eq } from 'drizzle-orm';
import { approvedEmails } from './auth';
import { db, type DatabaseReader } from './db';
import { user, workspaces } from './db/schema';
import { isApprovedMember } from './member-access';

export async function requireWorkspace(locals: App.Locals) {
	if (!locals.user) redirect(303, '/login');
	const workspace = await findWorkspace();
	if (!workspace) error(503, 'The Managr workspace has not been initialized.');
	return { workspace, member: locals.user };
}

export async function findWorkspace() {
	const [workspace] = await db.select().from(workspaces).where(eq(workspaces.slug, 'managr'));
	return workspace;
}

export async function availableMembers(reader: DatabaseReader = db) {
	const members = await reader.select({
		id: user.id, name: user.name, email: user.email, emailVerified: user.emailVerified
	}).from(user).orderBy(asc(user.name));
	return members.filter((member) => isApprovedMember(member, approvedEmails)).map(({ id, name }) => ({ id, name }));
}
