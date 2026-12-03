import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { auth, googleConfigured } from '#lib/server/auth.ts';

export const load: PageServerLoad = ({ cookies, locals, url }) => {
	if (locals.user) redirect(303, '/issues');
	const signedOut = cookies.get('managr-signed-out') === '1';
	if (signedOut) cookies.delete('managr-signed-out', { path: '/' });
	return { signedOut, googleConfigured, signInFailed: url.searchParams.get('failed') === '1' };
};

export const actions: Actions = {
	default: async ({ request }) => {
		if (!googleConfigured) return fail(503, { message: 'Google sign-in has not been configured.' });
		const result = await auth.api.signInSocial({
			headers: request.headers,
			body: { provider: 'google', callbackURL: '/issues', errorCallbackURL: '/login?failed=1' }
		});
		if (!result.url) return fail(502, { message: 'Google sign-in could not start. Try again.' });
		redirect(303, result.url, { external: ['https://accounts.google.com'] });
	}
};
