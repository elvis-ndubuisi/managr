import type { offlineIssueDetail } from '#lib/server/issue-sync.ts';
import type { IssueChoices, IssueSummary, getIssue } from '#lib/server/issues.ts';
import { issuePatchSchema, replayWindowMs, syncProtocol, type IssuePatch, type SyncMutation } from './protocol';

type Detail = NonNullable<Awaited<ReturnType<typeof offlineIssueDetail>>>;
type OfflineIssue = NonNullable<Awaited<ReturnType<typeof getIssue>>>;
export type Identity = { workspaceId: string; memberId: string };

export type Edit = SyncMutation & { createdAt: number; follows?: string; started?: boolean; problem?: string; current?: OfflineIssue | null };
export type OfflineState = Identity & {
	cursor: string;
	issues: IssueSummary[];
	choices: IssueChoices;
	details: Record<string, Detail>;
	edits: Edit[];
	lastSync: number;
};

const store = 'data';
const activeKey = 'active-identity';
const accountKey = (identity: Identity) => [identity.workspaceId, identity.memberId];
const changeEvent = 'managr-offline-change';
const channel = () => new BroadcastChannel(changeEvent);

function database() {
	return new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open('managr-offline', 1);
		request.onupgradeneeded = () => request.result.createObjectStore(store);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

async function accessState(update?: (state: OfflineState | undefined) => OfflineState | undefined) {
	const db = await database();
	try {
		return await new Promise<OfflineState | undefined>((resolve, reject) => {
			const transaction = db.transaction(store, update ? 'readwrite' : 'readonly');
			const records = transaction.objectStore(store);
			const active = records.get(activeKey);
			let state: OfflineState | undefined;
			function finish(existing: OfflineState | undefined) {
				state = update ? update(existing) : existing;
				if (!update) return;
				if (existing && (!state || !sameAccount(existing, state))) records.delete(accountKey(existing));
				if (state) {
					records.put(state, accountKey(state));
					records.put({ workspaceId: state.workspaceId, memberId: state.memberId }, activeKey);
				} else records.delete(activeKey);
			}
			active.onsuccess = () => {
				if (!active.result) { finish(undefined); return; }
				const request = records.get(accountKey(active.result as Identity));
				request.onsuccess = () => finish(request.result as OfflineState | undefined);
			};
			transaction.oncomplete = () => resolve(state);
			transaction.onerror = () => reject(transaction.error);
			transaction.onabort = () => reject(transaction.error);
		});
	} finally { db.close(); }
}

function notify() {
	window.dispatchEvent(new Event(changeEvent));
	const broadcast = channel();
	broadcast.postMessage(true);
	broadcast.close();
}

export const readOfflineState = () => accessState();

export function watchOfflineState(listener: () => void) {
	const broadcast = channel();
	broadcast.addEventListener('message', listener);
	window.addEventListener(changeEvent, listener);
	return () => {
		broadcast.close();
		window.removeEventListener(changeEvent, listener);
	};
}

export async function clearOfflineState(identity?: Identity) {
	await accessState((state) => !identity || state && sameAccount(state, identity) ? undefined : state);
	notify();
}

function sameAccount(state: Identity, identity: Identity) {
	return state.workspaceId === identity.workspaceId && state.memberId === identity.memberId;
}

async function updateState(identity: Identity, update: (state: OfflineState) => OfflineState) {
	const next = await accessState((state) => state && sameAccount(state, identity) ? update(state) : state);
	notify();
	return next;
}

type Snapshot = Pick<OfflineState, 'workspaceId' | 'memberId' | 'cursor' | 'issues' | 'choices'>;
type Changes = Identity & { outcome: 'changes' | 'snapshot_required'; cursor: string; head: string; issues: IssueSummary[];
	events: { issueId: string | null; kind: 'issue' | 'detail' | 'lookups' }[] };

async function syncRequest<T>(path: string, request?: RequestInit, identity?: Identity) {
	const response = await fetch('/api/sync/' + path, { ...request, cache: 'no-store' });
	if (response.status >= 500) throw new Error('Managr is temporarily unavailable.');
	const data = await response.json();
	if (response.status === 401 || data.outcome === 'revoked') {
		if (identity && data.outcome === 'revoked') await clearOfflineState(identity);
		throw new Error('Sign in to restore offline access.');
	}
	if (data.protocol !== syncProtocol) throw new Error('Reload Managr to resume offline sync.');
	return data as T;
}

async function fetchSnapshot(identity?: Identity) {
	const snapshot = await syncRequest<Snapshot>('snapshot', undefined, identity);
	if (identity && !sameAccount(snapshot, identity)) {
		await clearOfflineState(identity);
		throw new Error('The signed-in account changed.');
	}
	return snapshot;
}

export async function verifyOfflineAccess(identity: Identity) {
	const result = await syncRequest<Identity & { head: string }>('identity', undefined, identity);
	if (!sameAccount(result, identity)) {
		await clearOfflineState(identity);
		throw new Error('The signed-in account changed.');
	}
	return result.head;
}

export async function enableOffline() {
	const snapshot = await fetchSnapshot();
	await accessState((existing) => existing && sameAccount(existing, snapshot)
		? { ...existing, ...snapshot, lastSync: Date.now() }
		: { ...snapshot, details: {}, edits: [], lastSync: Date.now() });
	notify();
}

export async function rememberIssue(identity: Identity, detail: Detail) {
	const { id, version } = detail.issue;
	await updateState(identity, (state) => ({
		...state, details: (state.details[id]?.issue.version ?? -1) > version ? state.details : { ...state.details, [id]: detail }
	}));
}

export async function queueOfflineEdit(identity: Identity, issueId: string, version: number, fields: IssuePatch, replaceId?: string) {
	const patch = issuePatchSchema.parse(fields);
	const pending: Edit = { mutationId: crypto.randomUUID(), issueId, baseVersion: version, patch, createdAt: Date.now() };
	let queued = false;
	await updateState(identity, (state) => {
		const issueEdits = state.edits.filter((edit) => edit.issueId === issueId);
		if (replaceId) {
			if (issueEdits[0]?.mutationId !== replaceId || !issueEdits[0].problem) return state;
			queued = true;
			return { ...state, edits: state.edits.map((edit) => edit.mutationId === replaceId ? pending
				: edit.follows === replaceId ? { ...edit, follows: pending.mutationId } : edit) };
		}
		if (issueEdits.some((edit) => edit.problem)) return state;
		queued = true;
		return { ...state, edits: [...state.edits, { ...pending, follows: issueEdits.at(-1)?.mutationId }] };
	});
	if (!queued) throw new Error('Review conflicts for this issue before queuing another change.');
}

export async function discardOfflineEdit(identity: Identity, mutationId: string) {
	let discarded = false;
	await updateState(identity, (state) => {
		const removed = state.edits.find((edit) => edit.mutationId === mutationId);
		if (!removed || (removed.started && !removed.problem)) return state;
		discarded = true;
		return {
			...state, edits: state.edits.filter((edit) => edit.mutationId !== mutationId).map((edit) => edit.follows === mutationId
				? { ...edit, follows: removed.follows, baseVersion: removed.baseVersion, problem: removed.problem ? 'Review this edit after discarding the previous change.' : undefined,
					current: removed.current } : edit)
		};
	});
	if (!discarded) throw new Error('Wait for the sync response before discarding this edit.');
}

async function finishOfflineEdit(identity: Identity, mutationId: string, appliedVersion?: number, issue?: OfflineIssue | null) {
	await updateState(identity, (state) => ({
		...state, edits: state.edits.filter((edit) => edit.mutationId !== mutationId).map((edit) => edit.follows === mutationId
			? { ...edit, follows: undefined, baseVersion: appliedVersion ?? edit.baseVersion,
				problem: appliedVersion === undefined ? 'Review this edit against the current issue.' : undefined,
				current: appliedVersion === undefined ? issue : undefined }
			: edit)
	}));
}

async function pullChanges(state: OfflineState) {
	let after = state.cursor;
	for (let batch = 0; batch < 25; batch++) {
		const changes = await syncRequest<Changes>('changes?after=' + after, undefined, state);
		if (!sameAccount(changes, state)) {
			await clearOfflineState(state);
			throw new Error('The signed-in account changed.');
		}
		if (changes.outcome === 'snapshot_required' || changes.events.some((event) => event.kind === 'lookups')) {
			const snapshot = await fetchSnapshot(state);
			const active = new Set(snapshot.issues.map((issue) => issue.id));
			const detailIds = Object.keys(state.details).filter((id) => active.has(id));
			const details = await refreshDetails(state, detailIds);
			await updateState(state, (current) => {
				if (BigInt(current.cursor) > BigInt(snapshot.cursor)) return current;
				const retained = Object.fromEntries(Object.entries(current.details).filter(([id]) => active.has(id)));
				for (const [id, issue] of Object.entries(details)) if ((retained[id]?.issue.version ?? -1) <= issue.issue.version) retained[id] = issue;
				return { ...current, ...snapshot, details: retained, lastSync: Date.now() };
			});
			return;
		}
		if (changes.outcome !== 'changes') throw new Error('Managr could not read the change journal.');
		const changed = new Set(changes.events.flatMap((event) => event.issueId ? [event.issueId] : []));
		const issueIds = new Set(changes.events.flatMap((event) => event.kind === 'issue' && event.issueId ? [event.issueId] : []));
		const details = await refreshDetails(state, [...changed].filter((id) => state.details[id]));
		await updateState(state, (current) => {
			if (BigInt(current.cursor) > BigInt(changes.cursor)) return current;
			const issues = [...current.issues.filter(({ id }) => !issueIds.has(id)), ...changes.issues];
			const next = { ...current.details };
			for (const id of changed) {
				if (!state.details[id]) continue;
				const issue = details[id];
				if (!issue) delete next[id];
				else if ((next[id]?.issue.version ?? -1) <= issue.issue.version) next[id] = issue;
			}
			return { ...current, cursor: changes.cursor, issues, details: next, lastSync: Date.now() };
		});
		if (changes.cursor === changes.head) return;
		after = changes.cursor;
	}
}

async function refreshDetails(identity: Identity, ids: string[]) {
	const results: Record<string, Detail> = {};
	for (const id of ids) {
		const result = await syncRequest<Identity & { detail: Detail | null }>('snapshot?issue=' + id, undefined, identity);
		if (!sameAccount(result, identity)) {
			await clearOfflineState(identity);
			throw new Error('The signed-in account changed.');
		}
		if (result.detail) results[id] = result.detail;
	}
	return results;
}

async function syncQueuedEdits() {
	const state = await readOfflineState();
	if (!state) return;
	for (const { mutationId } of state.edits) {
		let pending: Edit | undefined;
		await accessState((current) => {
			if (!current || !sameAccount(current, state)) return current;
			const edit = current.edits.find((item) => item.mutationId === mutationId);
			if (!edit || edit.problem || edit.follows) return current;
			pending = { ...edit, started: true };
			return { ...current, edits: current.edits.map((item) => item.mutationId === mutationId ? pending! : item) };
		});
		if (!pending) continue;
		const { issueId, baseVersion, patch, createdAt } = pending;
		const { workspaceId, memberId } = state;
		const result = Date.now() - createdAt > replayWindowMs
			? { outcome: 'invalid', message: 'Review and confirm this edit again.', issue: undefined, appliedVersion: undefined }
			: await syncRequest<{ outcome: 'applied' | 'conflict' | 'invalid'; message?: string; issue?: OfflineIssue | null; appliedVersion?: number }>('mutations', {
				method: 'POST', headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ protocol: syncProtocol, workspaceId, memberId, mutation: { issueId, mutationId, baseVersion, patch } })
			}, state);
		if (result.outcome === 'applied') await finishOfflineEdit(state, mutationId, result.appliedVersion, result.issue);
		else await updateState(state, (current) => ({
			...current, edits: current.edits.map((edit) => edit.mutationId === mutationId
				? { ...edit, problem: result.message ?? 'Review this edit.', current: result.issue } : edit)
		}));
	}
	await pullChanges(state);
}

export function startOfflineSync(identity?: Identity, workspaceChanged?: () => void) {
	let timer: ReturnType<typeof setTimeout>;
	let stopped = false;
	let running = false;
	let delay = 10_000;
	let socket: WebSocket | undefined;
	let socketRetry: ReturnType<typeof setTimeout>;
	let lastHead: string | undefined;

	function openStream() {
		if (socket || stopped || !navigator.onLine) return;
		const url = new URL('/api/sync/stream', location.href);
		url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
		socket = new WebSocket(url);
		socket.addEventListener('message', () => { void kick(); });
		socket.addEventListener('close', () => {
			socket = undefined;
			if (!stopped) socketRetry = setTimeout(kick, 2_500);
		}, { once: true });
	}

	async function kick() {
		if (running || stopped) return;
		clearTimeout(timer);
		running = true;
		try {
			const state = await readOfflineState();
			const account = identity ?? state;
			if (account && navigator.onLine) {
				const head = await verifyOfflineAccess(account);
				if (lastHead !== undefined && head !== lastHead) workspaceChanged?.();
				lastHead = head;
				openStream();
			} else if (socket) socket.close();

			if (state && identity && !sameAccount(state, identity)) await clearOfflineState(state);
			else if (state && navigator.onLine) {
				if (navigator.locks) await navigator.locks.request('managr-offline-sync', { ifAvailable: true }, async (lock) => {
					if (lock) await syncQueuedEdits();
				});
				else await syncQueuedEdits();
			}
			delay = 10_000;
		} catch {
			delay = Math.min(delay * 2, 60_000);
		} finally {
			running = false;
			if (!stopped) timer = setTimeout(kick, delay);
		}
	}
	const unwatch = watchOfflineState(() => { void kick(); });
	window.addEventListener('online', kick);
	document.addEventListener('visibilitychange', kick);
	void kick();
	return () => {
		stopped = true;
		unwatch();
		clearTimeout(timer);
		clearTimeout(socketRetry);
		socket?.close();
		window.removeEventListener('online', kick);
		document.removeEventListener('visibilitychange', kick);
	};
}
