import { cursorSchema } from '#lib/features/sync/protocol.ts';
import { issueChanges, syncAccess, syncResponse } from '#lib/server/issue-sync.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	const access = await syncAccess(locals);
	if (access.response) return access.response;
	const after = cursorSchema.safeParse(url.searchParams.get('after'));
	if (!after.success) return syncResponse({ outcome: 'invalid' }, 400);
	return syncResponse({ workspaceId: access.workspaceId, memberId: access.memberId, ...await issueChanges(access.workspaceId, access.memberId, BigInt(after.data)) });
};
