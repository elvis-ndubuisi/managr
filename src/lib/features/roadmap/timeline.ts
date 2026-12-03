import { z } from 'zod';

const day = 86_400_000;
const monthFormat = /^([1-9]\d{3})-(0[1-9]|1[0-2])$/;
const isMonth = z.string().regex(monthFormat).refine((value) => value < '9999-01');
export type TimelinePeriod = { scale: 'month' | 'quarter'; month: string };

function shiftMonth(month: string, offset: number) {
	const [year, value] = month.split('-').map(Number);
	return new Date(Date.UTC(year, value - 1 + offset, 1)).toISOString().slice(0, 7);
}

export function timelinePeriod(scale: string | null, month: string | null, now = new Date()): TimelinePeriod {
	const periodScale = z.enum(['month', 'quarter']).catch('month').parse(scale);
	const selected = isMonth.safeParse(month);
	const periodMonth = selected.success ? selected.data : now.toISOString().slice(0, 7);
	const offset = periodScale === 'quarter' ? (Number(periodMonth.slice(5)) - 1) % 3 : 0;
	return { scale: periodScale, month: shiftMonth(periodMonth, -offset) };
}

function stamp(date: string) {
	return Date.parse(date + 'T00:00:00Z');
}

export function timelineRange({ scale, month }: TimelinePeriod) {
	const width = scale === 'quarter' ? 3 : 1;
	const next = shiftMonth(month, width);
	return {
		start: stamp(month + '-01'), end: stamp(next + '-01'), previous: shiftMonth(month, -width), next,
		columns: Array.from({ length: width }, (_, index) => shiftMonth(month, index))
	};
}

type Range = ReturnType<typeof timelineRange>;
export function timelinePlacement(start: string | null, target: string | null, range: Range) {
	if (!start && !target) return { kind: 'unscheduled' } as const;
	const first = stamp((start ?? target)!);
	const last = stamp((target ?? start)!);
	if (first >= range.end || last < range.start) return null;
	const duration = range.end - range.start;
	if (first === last) return { kind: 'marker', start: (first - range.start + day / 2) * 100 / duration } as const;
	const clippedStart = Math.max(first, range.start);
	return {
		kind: 'bar', start: (clippedStart - range.start) * 100 / duration,
		width: (Math.min(last + day, range.end) - clippedStart) * 100 / duration
	} as const;
}

export function timelineHref(path: string, period: TimelinePeriod) {
	return `${path}?view=timeline&scale=${period.scale}&month=${period.month}`;
}
