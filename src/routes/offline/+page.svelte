<script lang="ts">
	import { onMount } from 'svelte';
	import { issuePriorities, issueStatuses, priorityLabels, statusLabels } from '#lib/features/issues/issue.ts';
	import { issuePatchSchema, type IssuePatch } from '#lib/features/sync/protocol.ts';
	import {
		clearOfflineState, discardOfflineEdit, enableOffline, queueOfflineEdit, readOfflineState,
		startOfflineSync, verifyOfflineAccess, watchOfflineState, type Edit, type OfflineState
	} from '#lib/features/sync/local.ts';

	let offline = $state.raw<OfflineState>();
	let ready = $state(false);
	let connected = $state(false);
	let busy = $state(false);
	let message = $state('');
	let team = $state('');
	let selected = $state('');
	let board = $state(false);
	let mine = $state(false);
	let cycle = $state('');
	let verifiedAccount = '';
	let addEdit = $state(false);
	let editor = $state.raw<{ issue: OfflineState['issues'][number]; description?: string }>();
	let issue = $derived(offline?.issues.find(({ id }) => id === selected));
	let detail = $derived(offline?.details[selected]);
	let pending = $derived(offline?.edits.find(({ issueId }) => issueId === selected));
	let visible = $derived((offline?.issues ?? []).filter((item) => (!team || item.teamId === team) && (!cycle || item.cycleId === cycle) && (!mine || item.assigneeId === offline?.memberId)).sort((a, b) => b.number - a.number));

	function selectIssue(id: string, includeQueue = false) {
		selected = id;
		addEdit = includeQueue;
		const summary = offline?.issues.find((item) => item.id === id);
		const description = offline?.details[id]?.issue.description;
		const staged = includeQueue ? offline?.edits.filter((edit) => edit.issueId === id).map((edit) => edit.patch) ?? [] : [];
		editor = summary ? { issue: Object.assign({}, summary, ...staged),
			description: staged.reduce<string | undefined>((value, patch) => patch.description ?? value, description) } : undefined;
	}

	async function reload() {
		try {
			const current = await readOfflineState();
			const key = current ? current.workspaceId + ':' + current.memberId : '';
			if (current && navigator.onLine && key !== verifiedAccount) {
				try { await verifyOfflineAccess(current); verifiedAccount = key; }
				catch (error) {
					if (!(error instanceof TypeError)) { offline = undefined; return; }
				}
			}
			const hadEdit = offline?.edits.some((edit) => edit.issueId === selected);
			offline = current;
			if (selected && (!editor || (hadEdit && !offline?.edits.some((edit) => edit.issueId === selected)))) selectIssue(selected);
		} catch { message = 'Offline storage is unavailable in this browser.'; }
		finally { ready = true; }
	}
	onMount(() => {
		const params = new URLSearchParams(location.search);
		team = params.get('team') ?? '';
		cycle = params.get('cycle') ?? '';
		selected = params.get('issue') ?? '';
		board = params.get('view') === 'board';
		mine = params.get('scope') === 'mine';
		const updateConnection = () => {
			connected = navigator.onLine;
			if (connected) { verifiedAccount = ''; offline = undefined; }
			void reload();
		};
		const refresh = () => { void reload(); };
		const unwatch = watchOfflineState(refresh);
		const stop = startOfflineSync();
		window.addEventListener('online', updateConnection);
		window.addEventListener('offline', updateConnection);
		updateConnection();
		refresh();
		return () => {
			stop();
			unwatch();
			window.removeEventListener('online', updateConnection);
			window.removeEventListener('offline', updateConnection);
		};
	});

	async function run(action: () => Promise<void>, success = '') {
		busy = true;
		message = '';
		try {
			await action();
			await reload();
			message = success;
		} catch (error) {
			message = error instanceof Error ? error.message : 'Offline storage is unavailable.';
		} finally { busy = false; }
	}

	function save(event: SubmitEvent) {
		event.preventDefault();
		if (!offline || !editor || pending?.problem) return;
		const fields = new FormData(event.currentTarget as HTMLFormElement);
		const patch: IssuePatch = {};
		for (const [key, value] of fields) {
			let candidate: unknown = value;
			if (key === 'estimate') candidate = value ? Number(value) : null;
			if (key === 'labels') candidate = String(value).split(',').map((label) => label.trim().toLowerCase()).filter(Boolean);
			if (key === 'assigneeId') candidate = value || null;
			const previous = key === 'description' ? editor.description : editor.issue[key as keyof typeof editor.issue];
			if (JSON.stringify(previous) !== JSON.stringify(candidate)) Object.assign(patch, { [key]: candidate });
		}
		const validated = issuePatchSchema.safeParse(patch);
		if (!validated.success) { message = 'Change at least one field and review the values.'; return; }
		const current = offline;
		const { id, version } = editor.issue;
		void run(async () => { await queueOfflineEdit(current, id, version, validated.data); addEdit = false; }, 'Edit queued.');
	}

	function reapply(edit: Edit) {
		if (!offline || edit.current === null) return;
		const current = offline;
		const version = edit.current?.version ?? issue?.version;
		if (version === undefined) return;
		void run(() => queueOfflineEdit(current, edit.issueId, version, edit.patch, edit.mutationId), 'Edit queued again.');
	}
	function display(name: string, value: unknown) {
		if (name === 'status' && typeof value === 'string' && value in statusLabels) return statusLabels[value as keyof typeof statusLabels];
		if (name === 'priority' && typeof value === 'string' && value in priorityLabels) return priorityLabels[value as keyof typeof priorityLabels];
		if (Array.isArray(value)) return value.length ? value.join(', ') : 'None';
		return value === undefined ? 'Unavailable' : value === null || value === '' ? 'None' : String(value);
	}
</script>

<svelte:head><title>Offline workspace · Managr</title></svelte:head>
<main class="offline-workspace">
	<header class="team-home-header">
		<h1>Offline workspace</h1>
		<a class="button" href="/issues" data-sveltekit-reload>Back to workspace</a>
	</header>
	{#if message}<p role="status">{message}</p>{/if}
	{#if ready && !offline}
		<p>Enable offline access on this device to keep a local copy of issues and queue changes. Use a trusted device. Access changes take effect when it reconnects.</p>
		<button class="button primary" disabled={busy || !connected} onclick={() => run(enableOffline)}>Enable offline access</button>
	{:else if offline}
		<p>{connected ? 'Connected' : 'Offline'} · Last synced {new Date(offline.lastSync).toLocaleString()} · {offline.edits.length} pending</p>
		<button class="button" disabled={busy || offline.edits.length > 0} onclick={() => run(clearOfflineState)}>Disable offline access</button>
		{#if offline.edits.length}
			<h2>Pending edits</h2>
			<ul class="offline-issue-list">
				{#each offline.edits as edit (edit.mutationId)}
					<li><button class="button" onclick={() => selectIssue(edit.issueId)}>{offline.issues.find(({ id }) => id === edit.issueId)?.title ?? 'Unavailable issue'}{edit.problem ? ' · Review edit' : ''}</button></li>
				{/each}
			</ul>
		{/if}
		{#if issue || pending}
			<section class="offline-editor">
				<h2>{issue?.title ?? 'Unavailable issue'}</h2>
				{#if pending && !addEdit}
					<p>{pending.problem ?? 'Waiting to sync.'}</p>
					{#each Object.entries(pending.patch) as [name, value] (name)}
						<p><strong>{name === 'assigneeId' ? 'Assignee' : name}</strong> · Queued {display(name, value)} · Current {display(name, pending.current === null ? undefined : pending.current !== undefined ? pending.current[name as keyof NonNullable<Edit['current']>] : (name === 'description' ? detail?.issue.description : issue?.[name as keyof NonNullable<typeof issue>]))}</p>
					{/each}
					<button class="button" disabled={busy || (pending.started && !pending.problem)} onclick={() => pending && offline && run(() => discardOfflineEdit(offline!, pending!.mutationId), 'Edit discarded.')}>Discard queued edit</button>
					{#if !pending.problem && issue}<button class="button" disabled={busy} onclick={() => selectIssue(selected, true)}>Queue another edit</button>{/if}
					{#if pending.problem && pending.current !== null && issue}
						<button class="button primary" disabled={busy} onclick={() => pending && reapply(pending)}>Reapply changes</button>
					{/if}
				{:else if editor}
					{@const draft = editor.issue}
					{#key draft.id + ':' + draft.version}
						<form class="offline-form" onsubmit={save}>
							<label>Title<input name="title" required maxlength="160" value={draft.title} /></label>
							{#if editor.description !== undefined}<label>Description<textarea name="description" rows="5" maxlength="20000">{editor.description}</textarea></label>{/if}
							<label>Status<select name="status" value={draft.status}>{#each issueStatuses as status}<option value={status}>{statusLabels[status]}</option>{/each}</select></label>
							<label>Priority<select name="priority" value={draft.priority}>{#each issuePriorities as priority}<option value={priority}>{priorityLabels[priority]}</option>{/each}</select></label>
							<label>Assignee<select name="assigneeId" value={draft.assigneeId ?? ''}><option value="">Unassigned</option>{#if draft.assigneeId && !offline.choices.members.some(({ id }) => id === draft.assigneeId)}<option value={draft.assigneeId}>{draft.assigneeName}</option>{/if}{#each offline.choices.members as member (member.id)}<option value={member.id}>{member.name}</option>{/each}</select></label>
							<label>Labels<input name="labels" value={draft.labels.join(', ')} /></label>
							<label>Estimate<input name="estimate" type="number" min="1" max="100" value={draft.estimate ?? undefined} /></label>
							<button class="button primary" disabled={busy}>Queue edit</button>
						</form>
					{/key}
				{/if}
				{#if detail?.related.length}
					<h3>Related issues</h3>
					<ul>{#each detail.related as item (item.id)}<li>{item.label} · MNG-{item.issue.number} {item.issue.title}</li>{/each}</ul>
				{/if}
				{#if detail?.comments.length}
					<h3>Discussion</h3>
					<ul>{#each detail.comments as comment (comment.id)}<li><strong>{comment.author ?? 'Former member'}</strong><p class="workflow-text">{comment.body}</p></li>{/each}</ul>
				{/if}
				<button class="button" onclick={() => selectIssue('')}>Close issue</button>
			</section>
		{/if}
		<div class="offline-filters">
			<label>Team<select bind:value={team}><option value="">All teams</option>{#each offline.choices.teams as item (item.id)}<option value={item.id}>{item.name}</option>{/each}</select></label>
			<label><input type="checkbox" bind:checked={mine} /> My issues</label>
			{#if cycle}<button class="button" onclick={() => cycle = ''}>Clear cycle</button>{/if}
			<button class="button" onclick={() => board = !board}>{board ? 'List view' : 'Board view'}</button>
		</div>
		{#if board}
			<div class="offline-board">
				{#each issueStatuses as status}
					<section><h2>{statusLabels[status]}</h2>{@render issueList(visible.filter((item) => item.status === status))}</section>
				{/each}
			</div>
		{:else}
			{@render issueList(visible)}
		{/if}
	{/if}
</main>

{#snippet issueList(rows: OfflineState['issues'])}
	<ul class="offline-issue-list">
		{#each rows as row (row.id)}
			<li><button class="button" onclick={() => selectIssue(row.id)}><span class="issue-number">MNG-{row.number}</span> {row.title}</button></li>
		{:else}
			<li>No issues</li>
		{/each}
	</ul>
{/snippet}

