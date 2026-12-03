import { describe, expect, it } from 'vitest';
import { isApprovedMember, parseApprovedEmails } from './member-access';

describe('workspace admission', () => {
	it('admits only verified accounts on the current allowlist', () => {
		const approved = parseApprovedEmails(' founder@example.com,\ndesigner@example.com ');
		expect(isApprovedMember({ email: 'Founder@Example.com', emailVerified: true }, approved)).toBe(true);
		expect(isApprovedMember({ email: 'founder@example.com', emailVerified: false }, approved)).toBe(false);
		expect(isApprovedMember({ email: 'visitor@example.com', emailVerified: true }, approved)).toBe(false);
		expect(isApprovedMember({ email: 'founder@example.com', emailVerified: true }, new Set())).toBe(false);
	});
});
