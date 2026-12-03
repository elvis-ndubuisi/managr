import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './db';
import { cycles, cycleSchedules, issueActivity, issues } from './db/schema';
import { InvalidInput, parseInput } from './form-input';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
const dayMs = 86_400_000;
const cadenceSchema = z.literal([7, 14, 21, 28], 'Choose a cycle duration between one and four weeks.');

export async function lockCycleSchedule(transaction: Transaction, workspaceId: string) {
	await transaction.execute(sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId}, 2))`);
}

export async function validateCycleAssignment(transaction: Transaction, workspaceId: string, cycleId: string | null | undefined) {
	if (!cycleId) return;
	const [cycle] = await transaction.select({ id: cycles.id }).from(cycles).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.id, cycleId), isNull(cycles.closedAt)));
	if (!cycle) throw new InvalidInput('Select the active cycle.');
}

export async function configureCycles(workspaceId: string, days: number, now = new Date()) {
	const cadenceDays = parseInput(cadenceSchema, days);
	return db.transaction(async (transaction) => {
		await lockCycleSchedule(transaction, workspaceId);
		const [existing] = await transaction.select({ id: cycles.id }).from(cycles).where(eq(cycles.workspaceId, workspaceId)).limit(1);
		await transaction.insert(cycleSchedules).values({ workspaceId, cadenceDays }).onConflictDoUpdate({ target: cycleSchedules.workspaceId, set: { cadenceDays } });
		if (!existing) await transaction.insert(cycles).values({ workspaceId, number: 1, startsAt: now, endsAt: new Date(now.getTime() + cadenceDays * dayMs) });
	});
}

export async function advanceCycles(workspaceId: string, close?: { cycleId: string; memberId: string }, now = new Date()) {
	await db.transaction(async (transaction) => {
		await lockCycleSchedule(transaction, workspaceId);
		const [schedule] = await transaction.select().from(cycleSchedules).where(eq(cycleSchedules.workspaceId, workspaceId));
		let [cycle] = await transaction.select().from(cycles).where(and(eq(cycles.workspaceId, workspaceId), isNull(cycles.closedAt)));
		if (!schedule || !cycle || (close && close.cycleId !== cycle.id)) return;
		while (cycle.endsAt <= now || close?.cycleId === cycle.id) {
			const earlyClose = close?.cycleId === cycle.id && cycle.endsAt > now;
			const boundary = earlyClose ? new Date(Math.max(now.getTime(), cycle.startsAt.getTime() + 1)) : cycle.endsAt;
			await transaction.update(cycles).set({ endsAt: boundary, closedAt: boundary }).where(eq(cycles.id, cycle.id));
			const [next] = await transaction.insert(cycles).values({
				workspaceId, number: cycle.number + 1, startsAt: boundary, endsAt: new Date(boundary.getTime() + schedule.cadenceDays * dayMs)
			}).returning();
			const carried = await transaction.update(issues).set({ cycleId: next.id, version: sql`${issues.version} + 1`, updatedAt: now })
				.where(and(eq(issues.workspaceId, workspaceId), eq(issues.cycleId, cycle.id), isNull(issues.archivedAt), ne(issues.status, 'done')))
				.returning({ id: issues.id });
			if (carried.length) {
				await transaction.insert(issueActivity).values(carried.map(({ id }) => ({
					workspaceId, issueId: id, actorId: close?.memberId, changes: [{ field: 'Cycle', from: String(cycle.number), to: String(next.number) }]
				})));
			}
			cycle = next;
		}
	});
}

export async function cycleOverview(workspaceId: string) {
	await advanceCycles(workspaceId);
	const [history, entries, [schedule]] = await Promise.all([
		db.select().from(cycles).where(eq(cycles.workspaceId, workspaceId)).orderBy(desc(cycles.number)),
		db.select({ id: issues.id, number: issues.number, title: issues.title, status: issues.status, cycleId: issues.cycleId }).from(issues)
			.where(and(eq(issues.workspaceId, workspaceId), isNull(issues.archivedAt))).orderBy(desc(issues.number)),
		db.select().from(cycleSchedules).where(eq(cycleSchedules.workspaceId, workspaceId))
	]);
	return { history, entries, cadenceDays: schedule?.cadenceDays ?? 14 };
}
