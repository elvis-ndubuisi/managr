<script lang="ts">
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import { enhance } from '$app/forms';
	import PlanningFields from '#lib/features/projects/PlanningFields.svelte';
	import Progress from '#lib/features/projects/Progress.svelte';
	import { targetDateLabel } from '#lib/features/projects/progress.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let dialog: HTMLDialogElement;
	let saving = $state(false);
</script>

<svelte:head><title>Projects · Managr</title></svelte:head>
<header class="view-header"><div><h1>Projects</h1><p>{data.projects.length} {data.projects.length === 1 ? 'project' : 'projects'} in your workspace</p></div><button class="button primary" onclick={() => dialog.showModal()}><span aria-hidden="true">+</span> New project</button></header>
<div class="workspace-content">
	{#if data.projects.length === 0}
		<div class="empty-state"><h2>No projects yet</h2><p>Create a project to organize related issues and milestones.</p><button class="button primary" onclick={() => dialog.showModal()}>New project</button></div>
	{:else}
		<div class="project-grid">
			{#each data.projects as project (project.id)}
				<a class="project-card surface" href={`/projects/${project.id}`}>
					<span class="project-icon" aria-hidden="true">◇</span>
					<h2>{project.title}</h2>
					{#if project.description}<p>{project.description}</p>{/if}
					<div class="project-card-progress"><Progress {...project} /></div>
					{#if project.targetDate}<span class="target-date">Target {targetDateLabel(project.targetDate)}</span>{/if}
				</a>
			{/each}
		</div>
	{/if}
</div>
<dialog bind:this={dialog} class="modal" aria-labelledby="project-dialog-title">
	<DialogHeader id="project-dialog-title" title="New project" closeLabel="Close new project" onclose={() => dialog.close()} />
	<form method="POST" action="?/create" class="form-stack" use:enhance={() => {
		saving = true;
		return async ({ update }) => { try { await update({ reset: false }); } finally { saving = false; } };
	}}>
		<PlanningFields />
		{#if form?.message}<p class="form-error" role="alert">{form.message}</p>{/if}
		<div class="form-actions"><button class="button secondary" type="button" onclick={() => dialog.close()}>Cancel</button><button class="button primary" disabled={saving}>{saving ? 'Creating…' : 'Create project'}</button></div>
	</form>
</dialog>
