<script lang="ts">
	import { enhance } from '$app/forms';
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import ProgressUpdate from '#lib/features/updates/ProgressUpdate.svelte';
	import { healthLabels, updateHealth } from '#lib/features/updates/update.ts';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	let updateOpen = $state(false);
	let documentOpen = $state(false);
	let savingUpdate = $state(false);
	let savingDocument = $state(false);
</script>

<svelte:head><title>{data.title} updates · Managr</title></svelte:head>
<header class="view-header">
	<div class="detail-crumb"><a href={(data.target.kind === 'project' ? '/projects/' : '/roadmap/') + data.target.id}>{data.title}</a><span>›</span><span>Updates</span></div>
</header>
<div class="workspace-content planning-content team-home">
	<div class="workflow-filters">
		<button class="button primary" onclick={() => updateOpen = !updateOpen} aria-expanded={updateOpen}>Publish update</button>
		{#if data.target.kind === 'project'}<button class="button secondary" onclick={() => documentOpen = !documentOpen} aria-expanded={documentOpen}>New document</button>{/if}
	</div>
	<FormFeedback message={form?.message} />
	{#if updateOpen}{@render updateForm()}{/if}
	{#if documentOpen}{@render documentForm()}{/if}
	{#if data.target.kind === 'project'}
		<section aria-label="Project documents">
			<h2>Documents</h2>
			{#each data.documents as document (document.id)}
				<details class="surface workflow-update">
					<summary>{document.title}</summary>
					<Markdown text={document.body} />
					{#if document.authorId === data.memberId}<details><summary>Edit document</summary>{@render documentForm(document)}</details>{/if}
				</details>
			{:else}<p>No documents yet.</p>{/each}
		</section>
	{/if}
	<h2>Progress updates</h2>
	{#each data.updates as item (item.record.id)}
		<ProgressUpdate {item} />
		{#if item.record.authorId === data.memberId}<details><summary>Edit update</summary>{@render updateForm(item.record)}</details>{/if}
	{:else}<p>No progress updates yet.</p>{/each}
</div>

{#snippet updateForm(record?: (typeof data.updates)[number]['record'])}
	<form class="workflow-form surface" method="POST" action="?/publish" use:enhance={({ cancel }) => {
		if (savingUpdate) { cancel(); return; }
		savingUpdate = true;
		return async ({ result, update }) => {
			try { await update(); if (result.type === 'success') updateOpen = false; }
			finally { savingUpdate = false; }
		};
	}}>
		<input name="id" type="hidden" value={record?.id ?? ''} />
		<label>Health<select name="health" value={record?.health ?? 'on_track'}>{#each updateHealth as health}<option value={health}>{healthLabels[health]}</option>{/each}</select></label>
		<label>Summary (Markdown)<textarea name="summary" rows="4" maxlength="20000" required>{record?.summary ?? ''}</textarea></label>
		<label>Blockers (Markdown)<textarea name="blockers" rows="3" maxlength="20000">{record?.blockers ?? ''}</textarea></label>
		<label>Next checkpoint<input type="date" name="nextCheckpoint" value={record?.nextCheckpoint ?? ''} /></label>
		{#if !record && data.milestones.length}
			<label>Milestone<select name="milestoneId"><option value="">No milestone</option>{#each data.milestones as milestone (milestone.id)}<option value={milestone.id}>{milestone.project} · {milestone.title}</option>{/each}</select></label>
		{/if}
		<button class="button primary" disabled={savingUpdate}>{record ? 'Save correction' : 'Publish'}</button>
	</form>
{/snippet}

{#snippet documentForm(document?: (typeof data.documents)[number])}
	<form class="workflow-form surface" method="POST" action="?/document" use:enhance={({ cancel }) => {
		if (savingDocument) { cancel(); return; }
		savingDocument = true;
		return async ({ result, update }) => {
			try { await update(); if (result.type === 'success') documentOpen = false; }
			finally { savingDocument = false; }
		};
	}}>
		<input name="id" type="hidden" value={document?.id ?? ''} />
		<label>Document title<input name="title" maxlength="160" required value={document?.title ?? ''} /></label>
		<label>Document (Markdown)<textarea name="body" rows="6" maxlength="20000" required>{document?.body ?? ''}</textarea></label>
		<button class="button primary" disabled={savingDocument}>Save document</button>
	</form>
{/snippet}
