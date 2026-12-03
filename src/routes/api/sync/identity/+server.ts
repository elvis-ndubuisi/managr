import { syncAccess, syncHead, syncResponse } from '#lib/server/issue-sync.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => {
	const access = await syncAccess(locals);
	if (access.response) return access.response;
	return syncResponse({ workspaceId: access.workspaceId, memberId: access.memberId, head: await syncHead(access.workspaceId) });
};
