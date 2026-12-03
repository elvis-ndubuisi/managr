import { syncMutationSchema, syncProtocol } from '#lib/features/sync/protocol.ts';
import { replayIssueMutation, syncAccess, syncResponse } from '#lib/server/issue-sync.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, request, url }) => {
	const access = await syncAccess(locals);
	if (access.response) return access.response;
	if (request.headers.get('origin') !== url.origin || !request.headers.get('content-type')?.startsWith('application/json')) {
		return syncResponse({ outcome: 'invalid' }, 403);
	}
	const payload = await request.json().catch(() => null);
	const parsed = syncMutationSchema.safeParse(payload?.mutation);
	if (payload?.protocol !== syncProtocol || !parsed.success || payload?.workspaceId !== access.workspaceId || payload?.memberId !== access.memberId) {
		return syncResponse({ outcome: 'invalid', message: 'Review this edit before retrying.' }, 400);
	}
	const result = await replayIssueMutation(access.workspaceId, access.memberId, parsed.data);
	const status = result.outcome === 'applied' ? 200 : result.outcome === 'conflict' ? 409 : 422;
	return syncResponse(result, status);
};
