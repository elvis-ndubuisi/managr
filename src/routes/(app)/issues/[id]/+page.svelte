<script lang="ts">
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import { enhance } from '$app/forms';
	import IssueFields from '#lib/features/issues/IssueFields.svelte';
	import IssueThread from '#lib/features/issues/IssueThread.svelte';
	import IssueRelations from '#lib/features/issues/IssueRelations.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import { issueKey, priorityLabels, statusLabels } from '#lib/features/issues/issue.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let editing = $state(false);
	let saving = $state(false);
	let archiveDialog: HTMLDialogElement;
</script>

<svelte:head><title>{issueKey(data.issue)} · Managr</title></svelte:head>

<header class="view-header detail-header">
	<div class="detail-crumb"><a href="/issues">Issues</a><span>›</span><span>{issueKey(data.issue)}</span></div>
	<div class="view-actions">
		<button class="button secondary" onclick={() => archiveDialog.showModal()}>Archive</button>
		{#if !editing}<button class="button primary" onclick={() => (editing = true)}>Edit issue</button>{/if}
	</div>
</header>

<div class="workspace-content detail-content">
	{#if form?.message}<p class="form-error" role="alert">{form.message}</p>{/if}
	{#if editing}
		<form method="POST" action="?/update" class="form-stack surface" use:enhance={() => {
			saving = true;
			return async ({ result, update }) => {
				try { await update({ reset: false }); if (result.type === 'success') editing = false; }
				finally { saving = false; }
			};
		}}>
			<input type="hidden" name="version" value={data.issue.version} />
			<IssueFields issue={data.issue} choices={data.choices} />
			<div class="form-actions"><button type="button" class="button secondary" onclick={() => (editing = false)}>Cancel</button><button class="button primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></div>
		</form>
	{:else}
		<div class="detail-layout">
			<div class="issue-body"><section class="surface"><h1>{data.issue.title}</h1>{#if data.issue.description}<Markdown text={data.issue.description} />{:else}<p class="muted">No description yet.</p>{/if}</section>
		{#key data.issue.id}
			<IssueRelations relations={data.relations} />
			<IssueThread comments={data.comments} activity={data.activity} />
		{/key}
			</div>
			<aside class="surface issue-properties" aria-label="Issue properties">
				<h2>Properties</h2>
				<dl>
					<div><dt>Status</dt><dd><span class={`status-dot ${data.issue.status}`} aria-hidden="true"></span> {statusLabels[data.issue.status]}</dd></div>
					<div><dt>Priority</dt><dd>{priorityLabels[data.issue.priority]}</dd></div>
					<div><dt>Estimate</dt><dd>{data.issue.estimate ?? 'No estimate'}</dd></div>
					<div><dt>Cycle</dt><dd>{#if data.issue.cycleNumber}<a href="/cycles">Cycle {data.issue.cycleNumber}</a>{:else}No cycle{/if}</dd></div>
					<div><dt>Assignee</dt><dd>{data.issue.assigneeName ?? 'Unassigned'}</dd></div>
					<div><dt>Project</dt><dd>{#if data.issue.projectId}<a href={`/projects/${data.issue.projectId}`}>{data.issue.projectTitle}</a>{:else}No project{/if}</dd></div>
					<div><dt>Milestone</dt><dd>{data.choices.milestones.find(({ id }) => id === data.issue.milestoneId)?.title ?? 'No milestone'}</dd></div>
					<div><dt>Labels</dt><dd>{#if data.issue.labels.length}{#each data.issue.labels as label}<span class="tag issue-label">{label}</span>{/each}{:else}None{/if}</dd></div>
				</dl>
			</aside>
		</div>

	{/if}
</div>

<dialog bind:this={archiveDialog} aria-labelledby="archive-title" class="modal command-modal">
	<DialogHeader id="archive-title" title="Archive {issueKey(data.issue)}?" closeLabel="Close archive confirmation" onclose={() => archiveDialog.close()} />
	<form method="POST" action="?/archive" class="form-stack" use:enhance={() => async ({ result, update }) => { if (result.type === 'failure') archiveDialog.close(); await update(); }}>
		<input type="hidden" name="version" value={data.issue.version} />
		<p>Archiving removes this issue from active work and milestone progress.</p>
		<div class="form-actions"><button class="button secondary" type="button" onclick={() => archiveDialog.close()}>Cancel</button><button class="button danger">Archive issue</button></div>
	</form>
</dialog>
