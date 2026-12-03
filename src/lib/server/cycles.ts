import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, type Transaction } from './db';
import { cycleReports, cycles, cycleSchedules, issueActivity, issues } from './db/schema';
import { InvalidInput, parseInput } from './form-input';

const dayMs = 86_400_000;
const cadenceSchema = z.literal([7, 14, 21, 28], 'Choose a cycle duration between one and four weeks.');

export async function lockCycleSchedule(transaction: Transaction, workspaceId: string) {
	await transaction.execute(sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId}, 2))`);
}

export async function validateCycleAssignment(transaction: Transaction, workspaceId: string, teamId: string, cycleId: string | null | undefined) {
	if (!cycleId) return;
	const [cycle] = await transaction.select({ id: cycles.id }).from(cycles).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.teamId, teamId), eq(cycles.id, cycleId), isNull(cycles.closedAt)));
	if (!cycle) throw new InvalidInput('Select the active cycle for this team.');
}

export async function configureCycles(workspaceId: string, teamId: string, days: number, now = new Date()) {
	const cadenceDays = parseInput(cadenceSchema, days);
	return db.transaction(async (transaction) => {
		await lockCycleSchedule(transaction, workspaceId);
		const [existing] = await transaction.select({ id: cycles.id }).from(cycles).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.teamId, teamId))).limit(1);
		await transaction.insert(cycleSchedules).values({ workspaceId, teamId, cadenceDays }).onConflictDoUpdate({ target: cycleSchedules.teamId, set: { cadenceDays } });
		if (!existing) await transaction.insert(cycles).values({ workspaceId, teamId, number: 1, startsAt: now, endsAt: new Date(now.getTime() + cadenceDays * dayMs) });
	});
}

export async function advanceCycles(workspaceId: string, teamId: string, close?: { cycleId: string; memberId: string }, now = new Date()) {
	await db.transaction(async (transaction) => {
		await lockCycleSchedule(transaction, workspaceId);
		if (close) {
			const [requested] = await transaction.select({ id: cycles.id }).from(cycles)
				.where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.teamId, teamId), eq(cycles.id, close.cycleId)));
			if (!requested) throw new InvalidInput('Select a cycle from this team.');
		}
		const [schedule] = await transaction.select().from(cycleSchedules).where(and(eq(cycleSchedules.workspaceId, workspaceId), eq(cycleSchedules.teamId, teamId)));
		let [cycle] = await transaction.select().from(cycles).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.teamId, teamId), isNull(cycles.closedAt)));
		if (!schedule || !cycle || (close && close.cycleId !== cycle.id)) return;
		while (cycle.endsAt <= now || close?.cycleId === cycle.id) {
			const earlyClose = close?.cycleId === cycle.id && cycle.endsAt > now;
			const boundary = earlyClose ? new Date(Math.max(now.getTime(), cycle.startsAt.getTime() + 1)) : cycle.endsAt;
			const eligible = and(eq(issues.workspaceId, workspaceId), eq(issues.teamId, teamId), eq(issues.cycleId, cycle.id), isNull(issues.archivedAt));
			const closingIssues = await transaction.select({ status: issues.status, estimate: issues.estimate }).from(issues)
				.where(eligible).orderBy(issues.id).for('update');
			const completed = closingIssues.filter(({ status }) => status === 'done');
			const carried = closingIssues.filter(({ status }) => status !== 'done');
			await transaction.insert(cycleReports).values({
				cycleId: cycle.id, workspaceId, teamId, completed: completed.length, rolledOver: carried.length,
				completedEstimate: completed.reduce((sum, issue) => sum + (issue.estimate ?? 0), 0),
				rolledOverEstimate: carried.reduce((sum, issue) => sum + (issue.estimate ?? 0), 0)
			});
			await transaction.update(cycles).set({ endsAt: boundary, closedAt: boundary }).where(eq(cycles.id, cycle.id));
			const [next] = await transaction.insert(cycles).values({
				workspaceId, teamId, number: cycle.number + 1, startsAt: boundary, endsAt: new Date(boundary.getTime() + schedule.cadenceDays * dayMs)
			}).returning();
			const moved = await transaction.update(issues).set({ cycleId: next.id, version: sql`${issues.version} + 1`, updatedAt: now })
				.where(and(eligible, ne(issues.status, 'done')))
				.returning({ id: issues.id });
			if (moved.length) {
				await transaction.insert(issueActivity).values(moved.map(({ id }) => ({
					workspaceId, issueId: id, actorId: close?.memberId, changes: [{ field: 'Cycle', from: String(cycle.number), to: String(next.number) }]
				})));
			}
			cycle = next;
		}
	});
}

export async function cycleOverview(workspaceId: string, teamId: string) {
	await advanceCycles(workspaceId, teamId);
	const [history, entries, [schedule], reports] = await Promise.all([
		db.select().from(cycles).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.teamId, teamId))).orderBy(desc(cycles.number)),
		db.select({ id: issues.id, number: issues.number, title: issues.title, status: issues.status, cycleId: issues.cycleId }).from(issues)
			.where(and(eq(issues.workspaceId, workspaceId), eq(issues.teamId, teamId), isNull(issues.archivedAt))).orderBy(desc(issues.number)),
		db.select().from(cycleSchedules).where(and(eq(cycleSchedules.workspaceId, workspaceId), eq(cycleSchedules.teamId, teamId))),
		db.select().from(cycleReports).where(and(eq(cycleReports.workspaceId, workspaceId), eq(cycleReports.teamId, teamId)))
	]);
	return { history, entries, reports, cadenceDays: schedule?.cadenceDays ?? 14 };
}


export async function advanceWorkspaceCycles(workspaceId: string) {
	const schedules = await db.select({ teamId: cycleSchedules.teamId }).from(cycleSchedules)
		.where(eq(cycleSchedules.workspaceId, workspaceId));
	for (const { teamId } of schedules) await advanceCycles(workspaceId, teamId);
}
