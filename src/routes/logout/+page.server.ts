import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { auth } from '#lib/server/auth.ts';

export const load: PageServerLoad = () => redirect(303, '/login');

export const actions: Actions = {
	default: async ({ cookies, request }) => {
		await auth.api.signOut({ headers: request.headers });
		cookies.set('managr-signed-out', '1', { path: '/', maxAge: 60 });
		redirect(303, '/login');
	}
};
