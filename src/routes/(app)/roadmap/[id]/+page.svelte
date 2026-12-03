<script lang="ts">
	import { enhance } from '$app/forms';
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import InitiativeFields from '#lib/features/roadmap/InitiativeFields.svelte';
	import ProjectTimeline from '#lib/features/roadmap/ProjectTimeline.svelte';
	import Progress from '#lib/features/projects/Progress.svelte';
	import { initiativeStatusLabels, projectStatusLabels } from '#lib/features/projects/planning.ts';
	import { targetDateLabel } from '#lib/features/projects/progress.ts';
	import { timelineHref } from '#lib/features/roadmap/timeline.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let dialog: HTMLDialogElement;
	let saving = $state(false);
	let path = $derived(`/roadmap/${data.initiative.id}`);
	let totals = $derived(data.projects.reduce((sum, project) => ({
		total: sum.total + project.total, completed: sum.completed + project.completed
	}), { total: 0, completed: 0 }));
</script>

<svelte:head><title>{data.initiative.title} · Roadmap · Managr</title></svelte:head>
<header class="view-header">
	<div class="detail-crumb"><a href="/roadmap">Roadmap</a><span>›</span><span>{data.initiative.title}</span></div>
	<div class="view-actions">
		<a class="button secondary" href={`/updates/initiative/${data.initiative.id}`}>Updates</a>
		<button class="button secondary" onclick={() => dialog.showModal()}>Edit initiative</button>
	</div>
</header>
<div class="workspace-content planning-content">
	<div class="initiative-summary">
		<div>
			<h1>{data.initiative.title}</h1>
			<div class="tag-list">
				<span class="tag">{initiativeStatusLabels[data.initiative.status]}</span>
				{#if data.initiative.owner}<span class="muted">{data.initiative.owner}</span>{/if}
				{#if data.initiative.targetDate}<span class="target-date">Target {targetDateLabel(data.initiative.targetDate)}</span>{/if}
			</div>
			{#if data.initiative.description}<Markdown text={data.initiative.description} />{/if}
		</div>
		<div class="surface"><Progress title={data.initiative.title} {...totals} /></div>
	</div>
	<nav class="scope-tabs planning-tabs" aria-label="Initiative view">
		<a href={path} aria-current={!data.timeline ? 'page' : undefined}>Projects</a>
		<a href={timelineHref(path, data.period)} aria-current={data.timeline ? 'page' : undefined}>Timeline</a>
	</nav>
	<FormFeedback message={form?.message} />
	{#if data.timeline}
		<ProjectTimeline projects={data.projects} milestones={data.milestones} period={data.period} {path} />
	{:else}
		{#if data.available.length}
			<form method="POST" action="?/project" class="view-actions planning-link-form" use:enhance>
				<select class="planning-select" name="projectId" aria-label="Project to link" required>
					<option value="">Choose a project</option>
					{#each data.available as project (project.id)}<option value={project.id}>{project.title}</option>{/each}
				</select>
				<button class="button secondary" name="operation" value="link">Link project</button>
			</form>
		{/if}
		{#if data.projects.length}
			<ul class="initiative-list">
				{#each data.projects as project (project.id)}
					<li class="initiative-project">
						<a href={`/projects/${project.id}`}><strong>{project.title}</strong><span class="tag">{projectStatusLabels[project.status]}</span></a>
						<form method="POST" action="?/project" use:enhance>
							<input type="hidden" name="projectId" value={project.id} />
							<button class="text-button" name="operation" value="unlink" aria-label={`Unlink ${project.title}`}>Unlink</button>
						</form>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">No linked projects yet.</p>
		{/if}
	{/if}
</div>
<dialog bind:this={dialog} class="modal" aria-labelledby="initiative-edit-title">
	<DialogHeader id="initiative-edit-title" title="Edit initiative" closeLabel="Close initiative editor" onclose={() => dialog.close()} />
	<form method="POST" action="?/update" class="form-stack" use:enhance={() => {
		saving = true;
		return async ({ result, update }) => {
			try { await update({ reset: false }); if (result.type === 'success') dialog.close(); } finally { saving = false; }
		};
	}}>
		<InitiativeFields entry={data.initiative} members={data.members} />
		<FormFeedback message={form?.message} />
		<div class="form-actions"><button class="button secondary" type="button" onclick={() => dialog.close()}>Cancel</button><button class="button primary" disabled={saving}>Save initiative</button></div>
	</form>
</dialog>
