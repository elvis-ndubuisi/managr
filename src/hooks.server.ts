import type { Handle } from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { approvedEmails, auth } from '#lib/server/auth.ts';
import { isApprovedMember } from '#lib/server/member-access.ts';
import { svelteKitHandler } from 'better-auth/svelte-kit';

const handleBetterAuth: Handle = async ({ event, resolve }) => {
	const session = await auth.api.getSession({ headers: event.request.headers });

	if (session && isApprovedMember(session.user, approvedEmails)) {
		event.locals.session = session.session;
		event.locals.user = session.user;
	}

	return svelteKitHandler({ event, resolve, auth, building });
};

export const handle: Handle = handleBetterAuth;
