import { json } from '@sveltejs/kit';
import { findWorkspace } from '#lib/server/workspace.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	const headers = { 'cache-control': 'no-store' };
	try {
		const workspace = await findWorkspace();
		return json({ ready: Boolean(workspace) }, { status: workspace ? 200 : 503, headers });
	} catch {
		return json({ ready: false }, { status: 503, headers });
	}
};
