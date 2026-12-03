<script lang="ts">
	import IssueCard from '#lib/features/issues/IssueCard.svelte';
	import IssueRow from '#lib/features/issues/IssueRow.svelte';
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { getWorkspaceCommands } from '#lib/features/issues/commands.ts';
	import IssueViewControls from '#lib/features/issues/IssueViewControls.svelte';
	import { issueViewHref } from '#lib/features/issues/issue-view.ts';
	import { issueKey, issueStatuses, statusLabels, type IssueStatus } from '#lib/features/issues/issue.ts';
	import type { IssueSummary } from '#lib/server/issues.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const commands = getWorkspaceCommands();
	let pending = $state<Record<string, IssueStatus>>({});
	let dragging = $state<string | null>(null);
	let dropTarget = $state<IssueStatus | null>(null);
	let notice = $state('');
	let displayed = $derived(data.issues.map((issue) => ({ ...issue, status: pending[issue.id] ?? issue.status })));
	let groups = $derived(issueStatuses.map((status) => ({ status, issues: displayed.filter((issue) => issue.status === status) })));

	function keyboard(event: KeyboardEvent) {
		if (event.repeat || event.defaultPrevented) return;
		if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return;
		if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]')) return;
		if (data.view === 'list' && ['j', 'k'].includes(event.key.toLowerCase())) {
			const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-issue-link]')];
			const current = links.findIndex((link) => link === document.activeElement);
			const next = current < 0 ? 0 : Math.max(0, Math.min(links.length - 1, current + (event.key.toLowerCase() === 'j' ? 1 : -1)));
			event.preventDefault();
			links[next]?.focus();
		}
	}

	async function changeStatus(issue: IssueSummary, status: IssueStatus) {
		if (pending[issue.id] || issue.status === status) return;
		notice = '';
		pending[issue.id] = status;
		const body = new FormData();
		body.set('id', issue.id);
		body.set('version', String(issue.version));
		body.set('status', status);
		try {
			const response = await fetch('?/status', { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
			const result = deserialize(await response.text());
			if (result.type === 'failure') {
				if (result.status === 409 || result.status === 404) await invalidateAll();
				throw new Error(typeof result.data?.message === 'string' ? result.data.message : 'Status could not be saved.');
			}
			if (result.type === 'redirect') { window.location.assign(result.location); return; }
			if (result.type !== 'success') throw new Error('Status could not be saved.');
			await invalidateAll();
			notice = `${issueKey(issue)} moved to ${statusLabels[status]}.`;
		} catch (error) {
			notice = error instanceof Error ? error.message : 'Status could not be saved.';
		} finally {
			delete pending[issue.id];
		}
	}

	function drop(event: DragEvent, status: IssueStatus) {
		event.preventDefault();
		const issue = data.issues.find(({ id }) => id === dragging);
		dragging = null;
		dropTarget = null;
		if (issue) void changeStatus(issue, status);
	}
</script>

<svelte:head><title>Issues · Managr</title></svelte:head>
<svelte:window onkeydown={keyboard} />

<header class="view-header">
	<div><h1>Issues</h1><p>{displayed.length} {displayed.length === 1 ? 'issue' : 'issues'} in your workspace</p></div>
	<div class="view-actions">
		
		<button class="button primary" onclick={commands.create}><span aria-hidden="true">+</span> New issue</button>
	</div>
</header>

<div class="workspace-content">
	<div class="toolbar">
		<nav class="segmented" aria-label="Issue view">
			<a href={issueViewHref('list', data.filters)} aria-current={data.view === 'list' ? 'page' : undefined}>List</a>
			<a href={issueViewHref('board', data.filters)} aria-current={data.view === 'board' ? 'page' : undefined}>Board</a>
		</nav>
		<p role="status" class="action-notice">{notice}</p>
	</div>
	{#key issueViewHref(data.view, data.filters)}
		<IssueViewControls view={data.view} filters={data.filters} choices={data.issueChoices} savedViews={data.savedViews} />
	{/key}
	{#if form?.message}<p class="form-error" role="alert">{form.message}</p>{/if}

	{#snippet statusSelect(issue: IssueSummary)}
		<select class="status-select" aria-label={`Status for ${issueKey(issue)}`} value={issue.status} disabled={Boolean(pending[issue.id])}
			onchange={(event) => void changeStatus(issue, event.currentTarget.value as IssueStatus)}>
			{#each issueStatuses as status}<option value={status}>{statusLabels[status]}</option>{/each}
		</select>
	{/snippet}

	{#if displayed.length === 0 && data.view === 'list'}
		{#if Object.keys(data.filters).length}<div class="empty-state"><h2>No matching issues</h2><p>Adjust your filters to see more issues.</p></div>
		{:else}<div class="empty-state"><h2>No issues yet</h2><p>Create an issue to start tracking work.</p><button class="button primary" onclick={commands.create}>New issue</button></div>{/if}
	{:else if data.view === 'list'}
		<div class="issue-list">
			{#each groups as group (group.status)}
				{#if group.issues.length}
					<section class="issue-group" aria-label={statusLabels[group.status]}>
						<header><span class={`status-dot ${group.status}`} aria-hidden="true"></span><h2>{statusLabels[group.status]}</h2><span class="count">{group.issues.length}</span></header>
						{#each group.issues as issue (issue.id)}
							<IssueRow {issue} {statusSelect} />
						{/each}
					</section>
				{/if}
			{/each}
		</div>
	{:else}
		<div class="board" aria-label="Issue board">
			{#each groups as group (group.status)}
				<section class:drop-target={dropTarget === group.status} class="board-column" aria-label={statusLabels[group.status]}
					ondragover={(event) => { if (dragging) { event.preventDefault(); dropTarget = group.status; } }}
					ondrop={(event) => drop(event, group.status)}>
					<header><span class={`status-dot ${group.status}`} aria-hidden="true"></span><h2>{statusLabels[group.status]}</h2><span class="count">{group.issues.length}</span></header>
					{#each group.issues as issue (issue.id)}
						<article class="board-card" draggable={!pending[issue.id]}
							ondragstart={(event) => { dragging = issue.id; event.dataTransfer?.setData('text/plain', issue.id); }}
							ondragend={() => { dragging = null; dropTarget = null; }}>
							<IssueCard {issue} {statusSelect} />
						</article>
					{/each}
					{#if group.issues.length === 0}<p class="board-empty">No issues</p>{/if}
				</section>
			{/each}
		</div>
	{/if}
</div>


