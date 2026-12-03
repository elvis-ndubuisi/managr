import { describe, expect, it } from 'vitest';
import { timelinePeriod, timelineRange, timelinePlacement } from './timeline';

describe('project timeline', () => {
	it('uses calendar months and quarter boundaries in UTC', () => {
		expect(timelinePeriod('quarter', '2026-12', new Date('2027-01-01'))).toEqual({ scale: 'quarter', month: '2026-10' });
		expect(timelineRange({ scale: 'quarter', month: '2026-10' })).toMatchObject({
			previous: '2026-07', next: '2027-01', columns: ['2026-10', '2026-11', '2026-12']
		});
	});
	it('clips bars at the boundaries and distinguishes markers and missing dates', () => {
		const range = timelineRange({ scale: 'month', month: '2024-02' });
		expect(timelinePlacement('2024-01-12', '2024-02-29', range)).toEqual({ kind: 'bar', start: 0, width: 100 });
		expect(timelinePlacement(null, '2024-02-01', range)).toEqual({ kind: 'marker', start: 100 / 58 });
		expect(timelinePlacement(null, null, range)).toEqual({ kind: 'unscheduled' });
		expect(timelinePlacement('2024-03-01', null, range)).toBeNull();
	});
});
