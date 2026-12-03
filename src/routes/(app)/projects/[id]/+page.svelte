<script lang="ts">
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import { enhance } from '$app/forms';
	import PlanningFields from '#lib/features/projects/PlanningFields.svelte';
	import Progress from '#lib/features/projects/Progress.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import { targetDateLabel } from '#lib/features/projects/progress.ts';
	import IssueLink from '#lib/features/issues/IssueLink.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let dialog: HTMLDialogElement;
	let editor = $state<{ type: 'project' | 'milestone'; id?: string } | null>(null);
	let editingEntry = $derived(editor?.type === 'project' ? data.project : data.milestones.find(({ id }) => id === editor?.id));
	let saving = $state(false);

	function openEditor(type: 'project' | 'milestone', id?: string) {
		editor = { type, id };
		dialog.showModal();
	}
</script>

<svelte:head><title>{data.project.title} · Managr</title></svelte:head>
<header class="view-header detail-header">
	<div><a class="breadcrumb" href="/projects">← Projects</a><h1>{data.project.title}</h1>{#if data.project.targetDate}<p>Target {targetDateLabel(data.project.targetDate)}</p>{/if}</div>
	<div class="view-actions"><button class="button secondary" onclick={() => openEditor('project')}>Edit project</button><button class="button primary" onclick={() => openEditor('milestone')}><span aria-hidden="true">+</span> New milestone</button></div>
</header>
<div class="workspace-content project-detail">
	<section class="surface project-overview" aria-label="Project overview">
		{#if data.project.description}<Markdown text={data.project.description} />{/if}
		<div><Progress {...data.project} /></div>
	</section>
	<section aria-labelledby="milestones-heading">
		<h2 id="milestones-heading" class="section-title">Milestones</h2>
		{#if data.milestones.length === 0}<div class="surface muted">No milestones yet.</div>{/if}
		<div class="milestone-list">
			{#each data.milestones as milestone (milestone.id)}
				<article class="surface milestone" id={`milestone-${milestone.id}`}>
					<div class="milestone-heading"><div><h3>{milestone.title}</h3>{#if milestone.targetDate}<span class="target-date">Target {targetDateLabel(milestone.targetDate)}</span>{/if}</div><button class="button secondary" onclick={() => openEditor('milestone', milestone.id)}>Edit milestone</button></div>
					{#if milestone.description}<Markdown text={milestone.description} />{/if}
					<Progress {...milestone} />
					{#each data.issues.filter(({ milestoneId }) => milestoneId === milestone.id) as issue (issue.id)}
						<IssueLink {issue} />
					{/each}
				</article>
			{/each}
		</div>
	</section>
	<section aria-labelledby="project-issues-heading">
		<h2 id="project-issues-heading" class="section-title">Issues without a milestone</h2>
		<div class="surface">
			{#each data.issues.filter(({ milestoneId }) => !milestoneId) as issue (issue.id)}
				<IssueLink {issue} />
			{:else}<p class="muted">No issues without a milestone.</p>{/each}
		</div>
	</section>
</div>

<dialog bind:this={dialog} class="modal" aria-labelledby="planning-dialog-title" onclose={() => (editor = null)}>
	{#if editor}
		<DialogHeader id="planning-dialog-title" title={editor.type === 'project' ? 'Edit project' : editor.id ? 'Edit milestone' : 'New milestone'} closeLabel="Close editor" onclose={() => dialog.close()} />
		<form method="POST" action={editor.type === 'project' ? '?/update' : '?/milestone'} class="form-stack" use:enhance={() => {
			saving = true;
			return async ({ result, update }) => {
				try { await update({ reset: false }); if (result.type === 'success') dialog.close(); } finally { saving = false; }
			};
		}}>
			{#if editor.id}<input type="hidden" name="id" value={editor.id} />{/if}
			<PlanningFields entry={editingEntry} />
			{#if form?.message}<p class="form-error" role="alert">{form.message}</p>{/if}
			<div class="form-actions"><button class="button secondary" type="button" onclick={() => dialog.close()}>Cancel</button><button class="button primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></div>
		</form>
	{/if}
</dialog>
