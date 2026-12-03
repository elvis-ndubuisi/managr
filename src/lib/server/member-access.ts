type MemberIdentity = { email: string; emailVerified: boolean };

export function parseApprovedEmails(value: string) {
	return new Set(value.split(/[,\n]/).map((email) => email.trim().toLowerCase()).filter(Boolean));
}

export function isApprovedMember(user: MemberIdentity, approvedEmails: ReadonlySet<string>) {
	return user.emailVerified && approvedEmails.has(user.email.trim().toLowerCase());
}
