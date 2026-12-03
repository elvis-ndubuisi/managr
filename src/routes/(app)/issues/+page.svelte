<script lang="ts">
	import Columns3 from '@lucide/svelte/icons/columns-3';
	import List from '@lucide/svelte/icons/list';
	import Plus from '@lucide/svelte/icons/plus';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import StatusMark from '#lib/features/issues/StatusMark.svelte';
	import IssueCard from '#lib/features/issues/IssueCard.svelte';
	import IssueRow from '#lib/features/issues/IssueRow.svelte';
	import { afterNavigate } from '$app/navigation';
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { getWorkspaceCommands } from '#lib/features/issues/commands.ts';
	import IssueViewControls from '#lib/features/issues/IssueViewControls.svelte';
	import { issueViewHref } from '#lib/features/issues/issue-view.ts';
	import { issueKey, issuePriorities, issueStatuses, priorityLabels, statusLabels, type IssueStatus } from '#lib/features/issues/issue.ts';
	import type { IssueSummary } from '#lib/server/issues.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const commands = getWorkspaceCommands();
	let pending = $state<Record<string, IssueStatus>>({});
	let dragging = $state<string | null>(null);
	let dropTarget = $state<IssueStatus | null>(null);
	let notice = $state('');
	let error = $state('');
	let selecting = $state(false);
	let selected = $state<Record<string, number>>({});
	let bulkField = $state<'status' | 'priority' | 'assigneeId'>('status');
	let bulkValue = $state('');
	let bulkPending = $state(false);
	let bulkResults = $state<{ id: string; message?: string }[]>([]);
	let selectedCount = $derived(Object.keys(selected).length);

	function clearSelection() {
		selecting = false;
		selected = {};
		bulkResults = [];
	}
	afterNavigate(() => clearSelection());

	function toggleIssue(issue: IssueSummary) {
		if (bulkPending) return;
		selecting = true;
		if (issue.id in selected) delete selected[issue.id];
		else selected[issue.id] = issue.version;
	}

	async function submitBulk(event: SubmitEvent) {
		event.preventDefault();
		if (bulkPending || !selectedCount || !bulkValue) return;
		bulkPending = true;
		error = '';
		bulkResults = [];
		const body = new FormData();
		body.set('input', JSON.stringify({
			items: Object.entries(selected).map(([id, version]) => ({ id, version })),
			change: { field: bulkField, value: bulkValue === 'unassigned' ? null : bulkValue }
		}));
		try {
			const response = await fetch('?/bulk', { method: 'POST', body, headers: { accept: 'application/json', 'x-sveltekit-action': 'true' } });
			const result = deserialize(await response.text());
			if (result.type === 'redirect') { window.location.assign(result.location); return; }
			if (result.type !== 'success' || !Array.isArray(result.data?.results)) {
				error = result.type === 'failure' && typeof result.data?.message === 'string' ? result.data.message : 'The bulk changes could not be saved.';
				return;
			}
			bulkResults = result.data.results;
			for (const { id, message } of bulkResults) if (!message) delete selected[id];
			await invalidateAll();
			notice = `${bulkResults.length - bulkResults.filter(({ message }) => message).length} issues updated.`;
		} catch {
			error = 'The bulk response was interrupted. Refresh affected issues before retrying.';
		} finally { bulkPending = false; }
	}
	const scopes = [
		{ name: 'All issues', scope: undefined }, { name: 'Active', scope: 'active' }, { name: 'Backlog', scope: 'backlog' }
	] as const;
	let selectedTeam = $derived(data.issueChoices.teams.find(({ id }) => id === data.filters.team));
	let title = $derived(data.saved?.title ?? (data.cycle ? `Cycle ${data.cycle.number}` : data.filters.scope === 'mine' ? 'My Issues' : selectedTeam ? `${selectedTeam.name} issues` : 'Issues'));
	let filtered = $derived(Object.keys(data.filters).some((key) => key !== 'scope'));
	let displayed = $derived(data.issues.map((issue) => ({ ...issue, status: pending[issue.id] ?? issue.status })));
	let groups = $derived(issueStatuses.map((status) => ({ status, issues: displayed.filter((issue) => issue.status === status) })));

	function keyboard(event: KeyboardEvent) {
		if (event.repeat || event.defaultPrevented) return;
		if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return;
		if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]')) return;
		const key = event.key.toLowerCase();
		const link = document.activeElement?.closest<HTMLAnchorElement>('[data-issue-link]');
		const focusedIssue = Boolean(link);
		if (key === 'escape' && selecting) { clearSelection(); return; }
		if (key === 'x' && link) {
			const issue = displayed.find(({ id }) => link.pathname === `/issues/${id}`);
			if (issue) { event.preventDefault(); toggleIssue(issue); }
			return;
		}
		if (data.view === 'list' && (['j', 'k'].includes(key) || (focusedIssue && ['arrowdown', 'arrowup'].includes(key)))) {
			const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-issue-link]')];
			const current = links.findIndex((link) => link === document.activeElement);
			const next = current < 0 ? 0 : Math.max(0, Math.min(links.length - 1, current + (['j', 'arrowdown'].includes(key) ? 1 : -1)));
			event.preventDefault();
			links[next]?.focus();
		}
	}

	async function changeStatus(issue: IssueSummary, status: IssueStatus) {
		if (pending[issue.id] || issue.status === status) return;
		notice = '';
		error = '';
		pending[issue.id] = status;
		const body = new FormData();
		body.set('id', issue.id);
		body.set('version', String(issue.version));
		body.set('status', status);
		try {
			const response = await fetch('?/status', { method: 'POST', body, headers: { accept: 'application/json', 'x-sveltekit-action': 'true' } });
			const result = deserialize(await response.text());
			if (result.type === 'failure') {
				if (result.status === 409 || result.status === 404) await invalidateAll();
				throw new Error(typeof result.data?.message === 'string' ? result.data.message : 'Status could not be saved.');
			}
			if (result.type === 'redirect') { window.location.assign(result.location); return; }
			if (result.type !== 'success') throw new Error('Status could not be saved.');
			await invalidateAll();
			notice = `${issueKey(issue)} moved to ${statusLabels[status]}.`;
		} catch (failure) {
			error = failure instanceof Error ? failure.message : 'Status could not be saved.';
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

<svelte:head><title>{title} · Managr</title></svelte:head>
<svelte:window onkeydown={keyboard} />

<header class="view-header issue-heading"><h1>{title}</h1></header>

<div class="workspace-content issues-content">
	<div class="toolbar issue-toolbar">
		{#if data.filters.scope !== 'mine'}
			<nav class="scope-tabs" aria-label="Issue scope">
				{#each scopes as { name, scope } (name)}
					<a href={issueViewHref(data.view, { ...data.filters, scope }, data.saved?.id)} aria-current={data.filters.scope === scope ? 'page' : undefined}>{name}</a>
				{/each}
			</nav>
		{/if}
		<div class="issue-tool-actions">
			<button class="button secondary" type="button" aria-pressed={selecting} disabled={bulkPending} onclick={() => selecting ? clearSelection() : (selecting = true)}>Select issues</button>
			{#key issueViewHref(data.view, data.filters)}
				<IssueViewControls view={data.view} filters={data.filters} choices={data.issueChoices} savedViews={data.savedViews} saved={data.saved} cycle={data.cycle} canEdit={Boolean(data.saved && (data.saved.ownerId === data.memberId || data.canAdmin))} />
			{/key}
			<nav class="segmented" aria-label="Issue view">
				<a href={issueViewHref('list', data.filters, data.saved?.id)} aria-label="List" title="List view" aria-current={data.view === 'list' ? 'page' : undefined}><List size={15} aria-hidden="true" /></a>
				<a href={issueViewHref('board', data.filters, data.saved?.id)} aria-label="Board" title="Board view" aria-current={data.view === 'board' ? 'page' : undefined}><Columns3 size={15} aria-hidden="true" /></a>
			</nav>
		</div>
	</div>
	<FormFeedback message={notice} kind="status" />
	<FormFeedback message={error || form?.message} />

	{#if selecting}
		<form class="view-actions issue-bulk" onsubmit={submitBulk}>
			<span role="status">{selectedCount} selected</span>
			<select class="planning-select" aria-label="Bulk change" bind:value={bulkField} onchange={() => (bulkValue = '')} disabled={bulkPending}>
				<option value="status">Status</option><option value="priority">Priority</option><option value="assigneeId">Assignee</option>
			</select>
			<select class="planning-select" aria-label="Bulk value" bind:value={bulkValue} disabled={bulkPending}>
				<option value="">Choose a value</option>
				{#if bulkField === 'status'}
					{#each issueStatuses as status}<option value={status}>{statusLabels[status]}</option>{/each}
				{:else if bulkField === 'priority'}
					{#each issuePriorities as priority}<option value={priority}>{priorityLabels[priority]}</option>{/each}
				{:else}
					<option value="unassigned">Unassigned</option>
					{#each data.issueChoices.members as member (member.id)}<option value={member.id}>{member.name}</option>{/each}
				{/if}
			</select>
			<button class="button primary" disabled={bulkPending || !selectedCount || !bulkValue}>Apply to selected</button>
			<button class="button secondary" type="button" onclick={clearSelection} disabled={bulkPending}>Clear selection</button>
		</form>
		{#each bulkResults.filter(({ message }) => message) as item (item.id)}
			<FormFeedback message={`${data.issues.find(({ id }) => id === item.id)?.title ?? 'Issue'}: ${item.message}`} />
		{/each}
	{/if}
	{#snippet selection(issue: IssueSummary)}
		{#if selecting}
			<input type="checkbox" class="issue-selector" aria-label={`Select ${issueKey(issue)}`} checked={issue.id in selected}
				disabled={bulkPending} onchange={() => toggleIssue(issue)} />
		{/if}
	{/snippet}

	{#snippet statusSelect(issue: IssueSummary)}
		<select class="status-select" aria-label={`Status for ${issueKey(issue)}`} value={issue.status} disabled={Boolean(pending[issue.id])}
			onchange={(event) => void changeStatus(issue, event.currentTarget.value as IssueStatus)}>
			{#each issueStatuses as status}<option value={status}>{statusLabels[status]}</option>{/each}
		</select>
	{/snippet}

	{#if displayed.length === 0 && data.view === 'list'}
		{#if filtered}<EmptyState title="No matching issues" description="Adjust your filters to see more issues." />
		{:else if data.filters.scope}<EmptyState title="No issues in this view" />
		{:else}<EmptyState title="No issues yet" description="Create an issue to start tracking work."><button class="button primary" onclick={() => commands.create()}>New issue</button></EmptyState>{/if}
	{:else if data.view === 'list'}
		<div class="issue-list">
			{#each groups as group (group.status)}
				{#if group.issues.length}
					<section class="issue-group" aria-label={statusLabels[group.status]}>
						<header><StatusMark status={group.status} /><h2>{statusLabels[group.status]}</h2><span class="count">{group.issues.length}</span><IconButton class="group-add" label={`New ${statusLabels[group.status]} issue`} onclick={() => commands.create({ defaults: { status: group.status } })}><Plus size={14} aria-hidden="true" /></IconButton></header>
						{#each group.issues as issue (issue.id)}
							<IssueRow {issue} {statusSelect} {selection} />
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
					<header><StatusMark status={group.status} /><h2>{statusLabels[group.status]}</h2><span class="count">{group.issues.length}</span><IconButton class="group-add" label={`New ${statusLabels[group.status]} issue`} onclick={() => commands.create({ defaults: { status: group.status } })}><Plus size={14} aria-hidden="true" /></IconButton></header>
					{#each group.issues as issue (issue.id)}
						<article class="board-card" draggable={!pending[issue.id]}
							ondragstart={(event) => { dragging = issue.id; event.dataTransfer?.setData('text/plain', issue.id); }}
							ondragend={() => { dragging = null; dropTarget = null; }}>
							<IssueCard {issue} {statusSelect} {selection} />
						</article>
					{/each}

				</section>
			{/each}
		</div>
	{/if}
</div>
