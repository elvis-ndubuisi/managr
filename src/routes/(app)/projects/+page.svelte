<script lang="ts">
	import Folder from '@lucide/svelte/icons/folder';
	import Plus from '@lucide/svelte/icons/plus';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import FormFeedback from '#lib/components/FormFeedback.svelte';
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import { enhance } from '$app/forms';
	import ProjectFields from '#lib/features/projects/ProjectFields.svelte';
	import ProjectTimeline from '#lib/features/roadmap/ProjectTimeline.svelte';
	import { timelineHref } from '#lib/features/roadmap/timeline.ts';
	import { projectStatusLabels } from '#lib/features/projects/planning.ts';
	import Progress from '#lib/features/projects/Progress.svelte';
	import { targetDateLabel } from '#lib/features/projects/progress.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let dialog: HTMLDialogElement;
	let saving = $state(false);
</script>

<svelte:head><title>Projects · Managr</title></svelte:head>
<header class="view-header"><div><h1>Projects</h1><p>{data.projects.length} {data.projects.length === 1 ? 'project' : 'projects'} in your workspace</p></div><button class="button primary" onclick={() => dialog.showModal()}><Plus size={16} aria-hidden="true" /> New project</button></header>
<div class="workspace-content">
	<nav class="scope-tabs planning-tabs" aria-label="Project view">
		<a href="/projects" aria-current={!data.timeline ? 'page' : undefined}>List</a>
		<a href={timelineHref('/projects', data.period)} aria-current={data.timeline ? 'page' : undefined}>Timeline</a>
	</nav>
	{#if data.projects.length === 0}
		<EmptyState title="No projects yet" description="Create a project to organize related issues and milestones."><button class="button primary" onclick={() => dialog.showModal()}>New project</button></EmptyState>
	{:else if data.timeline}
		<ProjectTimeline projects={data.projects} milestones={data.milestones} period={data.period} path="/projects" />
	{:else}
		<div class="project-grid">
			{#each data.projects as project (project.id)}
				<a class="project-card surface" href={`/projects/${project.id}`}>
					<span class="project-icon" aria-hidden="true"><Folder size={17} /></span>
					<h2>{project.title}</h2>
					<p>{projectStatusLabels[project.status]} · {project.leadTeamName}</p>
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
		<ProjectFields {...data.choices} />
		<FormFeedback message={form?.message} />
		<div class="form-actions"><button class="button secondary" type="button" onclick={() => dialog.close()}>Cancel</button><button class="button primary" disabled={saving}>{saving ? 'Creating…' : 'Create project'}</button></div>
	</form>
</dialog>
