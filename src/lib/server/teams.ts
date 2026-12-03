import { error } from '@sveltejs/kit';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { WORKSPACE_ADMIN_EMAILS } from '$app/env/private';
import { approvedEmails } from './auth';
import { db, type DatabaseReader } from './db';
import { teamMemberships, teams } from './db/schema';
import { InvalidInput, parseForm, parseInput } from './form-input';
import { isApprovedMember, parseApprovedEmails } from './member-access';

const admins = parseApprovedEmails(WORKSPACE_ADMIN_EMAILS);
const nameSchema = z.string().min(1, 'Enter a team name.').max(80, 'Use up to 80 characters for the team name.');
const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, or hyphens for the team slug.').max(40);
export const teamIdSchema = z.guid('Select an available team.');
const teamInput = z.object({ name: nameSchema, slug: slugSchema });

export function isWorkspaceAdmin(member: { email: string; emailVerified: boolean }) {
	return isApprovedMember(member, approvedEmails) && isApprovedMember(member, admins);
}

export function requireWorkspaceAdmin(member: Parameters<typeof isWorkspaceAdmin>[0]) {
	if (!isWorkspaceAdmin(member)) error(403, 'Only workspace admins can manage team settings.');
}

export function listTeams(workspaceId: string, reader: DatabaseReader = db) {
	return reader.select({ id: teams.id, name: teams.name, slug: teams.slug, isDefault: teams.isDefault })
		.from(teams).where(eq(teams.workspaceId, workspaceId)).orderBy(asc(teams.name));
}

export type Team = Awaited<ReturnType<typeof listTeams>>[number];

export async function getTeam(workspaceId: string, id?: string | null) {
	const [team] = await db.select().from(teams).where(and(
		eq(teams.workspaceId, workspaceId), id ? eq(teams.id, parseInput(teamIdSchema, id)) : eq(teams.isDefault, true)
	));
	if (!team) throw new InvalidInput('Select an available team.');
	return team;
}

export async function joinedTeamIds(workspaceId: string, memberId: string) {
	const rows = await db.select({ id: teamMemberships.teamId }).from(teamMemberships)
		.where(and(eq(teamMemberships.workspaceId, workspaceId), eq(teamMemberships.userId, memberId)));
	return rows.map(({ id }) => id);
}

export async function createTeam(workspaceId: string, form: FormData) {
	const [team] = await db.insert(teams).values({ workspaceId, ...parseForm(teamInput, form) })
		.onConflictDoNothing({ target: [teams.workspaceId, teams.slug] }).returning({ id: teams.id });
	if (!team) throw new InvalidInput('A team already uses this slug.');
}

export async function renameTeam(workspaceId: string, id: string, name: string) {
	const team = await getTeam(workspaceId, parseInput(teamIdSchema, id));
	await db.update(teams).set({ name: parseInput(nameSchema, name) }).where(and(eq(teams.workspaceId, workspaceId), eq(teams.id, team.id)));
}

export async function changeTeamMembership(workspaceId: string, id: string, userId: string, join: boolean) {
	const team = await getTeam(workspaceId, parseInput(teamIdSchema, id));
	if (join) {
		await db.insert(teamMemberships).values({ workspaceId, teamId: team.id, userId }).onConflictDoNothing();
	} else {
		await db.delete(teamMemberships).where(and(eq(teamMemberships.workspaceId, workspaceId), eq(teamMemberships.teamId, team.id), eq(teamMemberships.userId, userId)));
	}
}
