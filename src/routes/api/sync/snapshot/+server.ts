import { z } from 'zod';
import { issueSnapshot, offlineIssueDetail, syncAccess, syncResponse } from '#lib/server/issue-sync.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	const access = await syncAccess(locals);
	if (access.response) return access.response;
	const detail = url.searchParams.get('issue');
	if (detail) {
		const parsed = z.guid().safeParse(detail);
		if (!parsed.success) return syncResponse({ outcome: 'invalid' }, 400);
		const record = await offlineIssueDetail(access.workspaceId, parsed.data);
		return syncResponse({ workspaceId: access.workspaceId, memberId: access.memberId, detail: record });
	}
	return syncResponse(await issueSnapshot(access.workspaceId, access.memberId));
};
